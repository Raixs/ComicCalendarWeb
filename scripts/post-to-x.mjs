#!/usr/bin/env node
// Anuncia en X (Twitter) los eventos nuevos: un post por evento con el enlace a su página
// (X enseña la tarjeta grande con su imagen), a través de Buffer.
//
// Reparto: los eventos que más tiempo tienen van a la cola de Buffer, que los publica en los
// huecos de su horario (Buffer → Settings → Posting schedule), hasta llenar sus 10 huecos; los
// que no caben, que son los más próximos, se publican al momento. Si Buffer pone en cola un post
// para después de su límite (latestPostTime: 3 horas antes de empezar), se publica al momento.
//
// Lo lanza .github/workflows/deploy.yml después de publicar la web, así la página y su imagen
// ya existen cuando X va a buscar la tarjeta. No guarda estado: los eventos ya anunciados se
// sacan de los posts del canal en Buffer (del enlace a la página del evento).
//
// Cabe de sobra en el plan gratuito de Buffer (1.000 llamadas cada 30 días y 10 posts en cola
// por canal): 1 llamada para leer los posts del canal, 1 por post nuevo y 1 más por cada post
// de la cola que haya que adelantar.
//
// Uso:
//   node scripts/post-to-x.mjs
// Variables de entorno:
//   BUFFER_API_KEY     clave de la API de Buffer (sin ella no se publica nada y se sale sin error)
//   BUFFER_ORG_ID      organización de Buffer
//   BUFFER_CHANNEL_ID  canal de X en Buffer
//   POST_SINCE         solo eventos creados desde ese día (YYYY-MM-DD)
//   DRY_RUN=1          enseña los posts que se crearían, sin crearlos
//   MAX_QUEUE          posts en cola como máximo (por defecto 10, los del plan gratuito)
//   EVENTS_URL / EVENTS_FILE  catálogo, como en build-site.mjs

import { appendFile, readFile } from 'node:fs/promises';
import { DOMParser } from 'linkedom';
import { DateUtils } from '../js/modules/utils.js';
import { eventPath } from '../js/modules/slug.js';
import { madridNow } from '../js/modules/week-agenda.js';
import { SITE_URL } from './lib/event-page.mjs';
import {
    eventPostText, eventsToAnnounce, latestPostTime, postedEventIds, splitPosts, xLength, X_MAX_LENGTH
} from './lib/social-post.mjs';

const API_URL = 'https://api.buffer.com';
const EVENTS_URL = process.env.EVENTS_URL || 'https://api.comicplan.com/v1/events/export';
const { BUFFER_API_KEY, BUFFER_ORG_ID, BUFFER_CHANNEL_ID, EVENTS_FILE, GITHUB_STEP_SUMMARY } = process.env;
const POST_SINCE = process.env.POST_SINCE || '';
const DRY_RUN = process.env.DRY_RUN === '1';
const MAX_QUEUE = Number(process.env.MAX_QUEUE) || 10;
// Llamadas que se dejan sin gastar (por si algo falla y para probar), en 30 días y en 24 horas
const RESERVE_30D = 150;
const RESERVE_24H = 50;
// Posts del canal que se leen para saber qué eventos ya se anunciaron (cubren de sobra 14 días)
const POSTS_TO_READ = 100;

const summary = [];
const log = (line) => {
    console.log(line);
    summary.push(line);
};

/* ------------------------------------------------------------------ */
/* Buffer                                                              */
/* ------------------------------------------------------------------ */

/** Llamadas que quedan en una ventana de la cabecera RateLimit: «"30d"; r=991; t=…». */
function remaining(header, window) {
    const match = new RegExp(`"${window}";\\s*r=(\\d+)`).exec(header || '');
    return match ? Number(match[1]) : Infinity;
}

let quota = { '24h': Infinity, '30d': Infinity };

async function buffer(query, variables = {}) {
    const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${BUFFER_API_KEY}` },
        body: JSON.stringify({ query, variables })
    });
    const limits = response.headers.get('ratelimit');
    if (limits) quota = { '24h': remaining(limits, '24h'), '30d': remaining(limits, '30d') };
    if (response.status === 429) throw new Error(`Buffer: límite de llamadas alcanzado (reintentar en ${response.headers.get('retry-after')} s)`);
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) throw new Error(`Buffer respondió ${response.status} ${response.statusText}`);
    if (body.errors?.length) {
        throw new Error(`Buffer: ${body.errors.map((e) => `${e.message}${e.extensions?.code ? ` (${e.extensions.code})` : ''}`).join('; ')}`);
    }
    return body.data;
}

const quotaLeft = () => quota['30d'] > RESERVE_30D && quota['24h'] > RESERVE_24H;

async function channelPosts() {
    const data = await buffer(`query ChannelPosts($first: Int!, $input: PostsInput!) {
        posts(first: $first, input: $input) { edges { node { id status text dueAt } } }
    }`, {
        first: POSTS_TO_READ,
        input: {
            organizationId: BUFFER_ORG_ID,
            filter: { channelIds: [BUFFER_CHANNEL_ID] },
            sort: [{ field: 'dueAt', direction: 'desc' }]
        }
    });
    return data.posts.edges.map((edge) => edge.node);
}

/** Crea el post: `addToQueue` (siguiente hueco del horario) o `shareNow` (al momento). */
async function createPost(text, mode) {
    const data = await buffer(`mutation CreatePost($input: CreatePostInput!) {
        createPost(input: $input) {
            ... on PostActionSuccess { post { id dueAt } }
            ... on MutationError { message }
        }
    }`, {
        input: { channelId: BUFFER_CHANNEL_ID, mode, schedulingType: 'automatic', assets: [], text }
    });
    return data.createPost;
}

/** Publica ya un post de la cola. */
async function publishPostNow(id) {
    const data = await buffer(`mutation PublishNow($id: PostId!) {
        publishPostNow(input: { id: $id }) {
            __typename
            ... on PostActionSuccess { post { id } }
        }
    }`, { id });
    return data.publishPostNow;
}

/* ------------------------------------------------------------------ */
/* Catálogo y web                                                      */
/* ------------------------------------------------------------------ */

async function loadEvents() {
    const data = EVENTS_FILE
        ? JSON.parse(await readFile(EVENTS_FILE, 'utf8'))
        : await fetch(EVENTS_URL, { headers: { Accept: 'application/json' } }).then((response) => {
            if (!response.ok) throw new Error(`La API respondió ${response.status} ${response.statusText}`);
            return response.json();
        });
    const events = Array.isArray(data) ? data : data.events;
    return events
        .filter((event) => Number.isInteger(event?.id) && typeof event.summary === 'string' && event.summary.trim()
            && DateUtils.parseDateTime(event.start_date))
        .map((event) => DateUtils.normalizeEventDates(event));
}

/** ¿Está ya publicada la página del evento? (Si se creó después de generar la web, aún no.) */
async function pageIsLive(event) {
    const response = await fetch(`${SITE_URL}${eventPath(event)}`, { method: 'HEAD' }).catch(() => null);
    return response?.status === 200;
}

/* ------------------------------------------------------------------ */

async function main() {
    if (!BUFFER_API_KEY && !DRY_RUN) {
        log('Sin BUFFER_API_KEY: no se publica nada en X.');
        return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(POST_SINCE)) throw new Error('Falta POST_SINCE (YYYY-MM-DD)');
    if (BUFFER_API_KEY && (!BUFFER_ORG_ID || !BUFFER_CHANNEL_ID)) throw new Error('Faltan BUFFER_ORG_ID o BUFFER_CHANNEL_ID');

    const now = madridNow();
    const events = await loadEvents();

    // Sin clave (solo en seco) no se sabe qué hay publicado: se enseña todo lo pendiente
    const posts = BUFFER_API_KEY ? await channelPosts() : [];
    const postedIds = postedEventIds(posts.map((post) => post.text));
    const queued = posts.filter((post) => !['sent', 'error', 'draft'].includes(post.status)
        && post.dueAt && Date.parse(post.dueAt) > Date.now()).length;

    const found = eventsToAnnounce(events, { postedIds, now, since: POST_SINCE });
    // Solo los que ya tienen su página publicada (si se creó después de generar la web, aún no)
    const pending = [];
    for (const event of found) {
        if (await pageIsLive(event)) pending.push(event);
        else log(`- ${event.id} ${event.summary}: su página aún no está publicada, se anunciará en la siguiente publicación.`);
    }
    const room = Math.max(0, MAX_QUEUE - queued);
    const { publishNow, queue } = splitPosts(pending, room);
    log(`Eventos por anunciar: ${pending.length} · en cola: ${queued} de ${MAX_QUEUE} · a la cola: ${queue.length} · al momento: ${publishNow.length}`);

    const today = now.slice(0, 10);
    const plan = [...publishNow.map((event) => [event, 'shareNow']), ...queue.map((event) => [event, 'addToQueue'])];
    let created = 0;
    for (const [event, mode] of plan) {
        if (BUFFER_API_KEY && !quotaLeft()) {
            log(`Se para para no gastar la reserva de llamadas (quedan ${quota['24h']} hoy y ${quota['30d']} en 30 días).`);
            break;
        }
        const text = eventPostText(event, { today, DOMParserImpl: DOMParser });
        if (xLength(text) > X_MAX_LENGTH) {
            log(`- ${event.id} ${event.summary}: el texto no cabe en ${X_MAX_LENGTH} caracteres, no se publica.`);
            continue;
        }
        const how = mode === 'shareNow' ? 'al momento' : 'a la cola';
        if (DRY_RUN) {
            log(`\n[en seco, ${how}] ${event.id} (${xLength(text)} caracteres):\n${text}\n`);
            created++;
            continue;
        }

        const result = await createPost(text, mode);
        if (!result?.post) {
            log(`- ${event.id} ${event.summary}: Buffer no lo aceptó (${result?.message || 'sin motivo'}). Se para aquí.`);
            break;
        }
        created++;
        const deadline = latestPostTime(event);
        const due = result.post.dueAt ? madridNow(new Date(result.post.dueAt)) : '';
        if (mode === 'addToQueue' && due > deadline) {
            // El hueco que le ha dado Buffer llega tarde para este evento: se publica ya
            const published = await publishPostNow(result.post.id);
            log(`- ${event.id} ${event.summary}: Buffer lo puso para ${due}, después de su límite (${deadline}); `
                + (published?.post ? 'publicado al momento.' : `no se pudo adelantar (${published?.__typename}).`));
            continue;
        }
        log(`- ${event.id} ${event.summary}: ${mode === 'shareNow' ? 'publicado al momento' : `en cola para ${due}`}`);
    }
    log(`${DRY_RUN ? 'Se crearían' : 'Posts nuevos:'} ${created}${BUFFER_API_KEY ? ` · llamadas que quedan: ${quota['24h']} hoy, ${quota['30d']} en 30 días` : ''}`);
}

try {
    await main();
} finally {
    if (GITHUB_STEP_SUMMARY && summary.length) {
        await appendFile(GITHUB_STEP_SUMMARY, `## Anuncios en X\n\n\`\`\`\n${summary.join('\n')}\n\`\`\`\n`);
    }
}
