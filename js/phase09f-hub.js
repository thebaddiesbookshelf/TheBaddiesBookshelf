
import { db, requireAccess } from './auth.js';
import { mountActivityNav, dateCentral, safeURL } from './phase09f-subnav.js';
import { showMonthlyHubTheme } from './monthly-activity-themes.js';
import { CARD_GROUPS, TRACKS, progress, activityIcon, TRACKER } from './phase09f-model.js?v=20270101-personal27';
import { getAnnual, joinTrack } from './phase09f-data.js?v=20270101-personal27';
import {refreshLaunch,launchMode,launchMessage,watchLaunch,activityKey} from './activity-launch.js';

const $ = id => document.getElementById(id);

function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
}

function link(label, href, secondary = false) {
    const a = el('a', label, 'gloss' + (secondary ? ' secondary' : ''));
    a.href = href;
    return a;
}

let access, annual = null, rows = [], legacy = [], preview = false;

const today = dateCentral();
const displayMonth = today < '2027-01-01' ? '2027-01' : today.slice(0, 7);

const requested = new URLSearchParams(location.search).get('tab');

const tab = ['monthly', 'bimonthly', 'annual'].includes(requested)
    ? requested
    : 'hub';

const planning = [
    {
        title: 'Monthly Bingo',
        frequency: 'monthly',
        description: 'January reading & activity board',
        starts_on: '2027-01-01',
        ends_on: '2027-01-31',
        destination_url: 'january-bingo-preview.html',
        kind: 'bingo'
    },
    {
        title: 'The Alphabet Affair™',
        frequency: 'monthly',
        description: 'Shared A–Z reading board',
        destination_url: 'alphabet-affair.html',
        kind: 'alphabet'
    },
    {
        title: 'Pokémon: The Baddie League',
        frequency: 'every_two_months',
        description: 'Reading-powered RPG-inspired adventure. Solo or crews of up to four. Sign up in Discord.',
        starts_on: '2027-01-01',
        ends_on: '2027-02-28',
        kind: 'league'
    },
    {
        title: 'Booked for Business',
        frequency: 'every_two_months',
        description: 'Run a storybook bookstore with your team. Fulfill customers’ requests and unlock shop upgrades. Sign up in Discord.',
        starts_on: '2027-01-01',
        ends_on: '2027-02-28',
        kind: 'bookstore'
    },
    {
        title: 'Baddie Book Chain — Season 3: Once Upon a Time',
        frequency: 'every_two_months',
        description: 'The Royal Scroll website will open through its own link.',
        starts_on: '2027-01-01',
        ends_on: '2027-02-28',
        kind: 'chain'
    },
    {
        title: 'The Dreambook™',
        frequency: 'annual',
        description: 'Your personal vision board & dreams.',
        destination_url: 'dreambook.html',
        kind: 'dream'
    }
];

// ========================================
// ACTIVITY CLASSIFICATIONS & DESCRIPTIONS
// ========================================

const CARD_INFO = {
    bingo: [
        'Individual',
        'Complete a themed board of reading and lifestyle prompts.'
    ],
    alphabet: [
        'Community',
        'Work together with fellow Baddies to complete a shared A–Z reading board. Resets monthly.'
    ],
    league: [
        'Individual or Team',
        'Embark on a reading-powered adventure solo or in a crew of up to four.'
    ],
    bookstore: [
        'Community',
        'Run a storybook bookstore, fulfill customer requests and unlock upgrades with your team.'
    ],
    chain: [
        'Community',
        'Journey through a shared reading list alongside fellow Baddies.'
    ],
    dream: [
        'Individual',
        'Create your personal vision board and track your dreams throughout the year.'
    ]
};

const FREQUENCY = {
    monthly: 'Monthly',
    every_two_months: 'Bimonthly',
    annual: 'Annual'
};

function appendCardInfo(copy, participation, frequency, description) {
    copy.append(
        el('p', participation + ' · ' + frequency, 'small')
    );

    copy.append(
        el('p', description, 'desc')
    );
}

function isDedicatedAnnual(row) {
    if (row.frequency !== 'annual') return false;

    const normalize = value =>
        String(value).toLowerCase().replace(/[^a-z0-9]/g, '');

    const title = normalize(row.title);

    return [
        'The A–Z Challenge',
        'A–Z Challenge',
        ...Object.values(TRACKS).map(t => t.name)
    ].some(name => normalize(name) === title);
}

// ========================================
// ACTIVITY TYPES & DESTINATIONS
// ========================================

function kind(row) {
    const t = row.title.toLowerCase();

    return row.kind || (
        t.includes('alphabet affair') ? 'alphabet' :
        t.includes('bingo') ? 'bingo' :
        t.includes('book chain') ? 'chain' :
        t.includes('dreambook') ? 'dream' :
        t.includes('baddie league') ? 'league' :
        t.includes('booked for') ? 'bookstore' :
        'other'
    );
}

function rowLink(row) {
    const k = kind(row);

    if (k === 'alphabet') {
        return 'alphabet-affair.html';
    }

    if (
        k === 'bingo' &&
        (row.starts_on || '').startsWith('2027-01')
    ) {
        return 'january-bingo-preview.html';
    }

    if (k === 'dream') {
        return 'dreambook.html';
    }

    return safeURL(row.destination_url);
}

// ========================================
// ACTIVITY DETAILS
// ========================================

function details(row) {
    const d = $('detailContent');

    d.replaceChildren(
        el('h2', row.title),
        el('p', row.description || '')
    );

    if (row.chapter_title) {
        d.append(
            el('p', row.chapter_title, 'chip9')
        );
    }

    if (row.starts_on || row.ends_on) {
        d.append(
            el(
                'p',
                [row.starts_on, row.ends_on]
                    .filter(Boolean)
                    .join(' – '),
                'small'
            )
        );
    }

    if (row.rules) {
        d.append(el('p', row.rules));
    }

    const u = rowLink(row);
    const group=row.frequency==='every_two_months'?'bimonthly':row.frequency==='monthly'?'monthly':'annual';
    const mode=launchMode(group,activityKey(row,kind(row)));

    if (u && mode==='open') {
        d.append(
            link(
                kind(row) === 'chain'
                    ? 'Open standalone site'
                    : ['league', 'bookstore'].includes(kind(row))
                        ? 'Sign up / Discord'
                        : 'Open activity',
                u
            )
        );
    } else {
        d.append(
            el('p', mode==='open'?'Link not configured yet.':launchMessage(group,activityKey(row,kind(row))), 'note9')
        );
    }

    const res = safeURL(row.resource_url);

    if (res && mode==='open') {
        d.append(link('Resources', res, true));
    }

    $('activityDetails').showModal();
}

// ========================================
// MONTHLY & BIMONTHLY ACTIVITY CARDS
// ========================================

function portal(row) {
    const k = kind(row);
    const card = el('article', null, 'portal');

    card.append(activityIcon(k));

    const copy = el('div', null, 'portal-copy');

    copy.append(el('h3', row.title));

    const info = CARD_INFO[k];

    appendCardInfo(
        copy,
        info?.[0] || 'Participation not specified',
        FREQUENCY[row.frequency] || 'Schedule not specified',
        info?.[1] || row.description || 'Activity details coming soon.'
    );

    const title =
        ['league', 'bookstore'].includes(k) ? 'Program details' :
        k === 'chain' ? 'Visit site' :
        k === 'bingo' ? 'View board' :
        'Open activity';

    const href = rowLink(row);
    const group=row.frequency==='every_two_months'?'bimonthly':row.frequency==='monthly'?'monthly':'annual';
    const mode=launchMode(group,activityKey(row,k));
    if(mode!=='open')copy.append(el('p',mode==='preview'?'Read-only preview':'Opens soon','small'));
    if(mode==='closed'){card.append(copy);return card;}

    if (href && ['bingo', 'dream', 'alphabet'].includes(k)) {
        copy.append(link(title, href));

    } else if (['league', 'bookstore', 'chain'].includes(k)) {
        copy.append(
            link(title, 'activity-program.html?program=' + k)
        );

    } else {
        const b = el('button', title, 'gloss');

        b.onclick = () => details(row);

        copy.append(b);
    }

    card.append(copy);

    return card;
}

// ========================================
// ANNUAL READING CHALLENGE CARDS
// ========================================

function annualCard(group) {
    const track = group[0];
    const t = TRACKS[track];

    const c = el('article', null, 'portal');

    c.append(activityIcon(track));

    const copy = el('div', null, 'portal-copy');

    copy.append(
        el(
            'h3',
            group.length === 2
                ? 'The A–Z Challenge'
                : t.name
        )
    );

    appendCardInfo(
        copy,
        'Individual',
        'Annual',
        group.length === 2
            ? 'Complete your personal A–Z reading trackers for book titles and authors.'
            : t.description
    );

    for (const key of group) {
        const p = annual
            ? progress(
                key,
                annual.entries.filter(e => e.track === key),
                annual.prompts
            )
            : null;

        const label = group.length === 2
            ? key === 'az-titles'
                ? 'Titles'
                : 'Authors'
            : '';

        const info = p
            ? (
                (
                    key === 'tropes'
                        ? p.done + ' / 3 realms'
                        : p.done + ' / ' + p.total
                )
                + (p.extended ? ' · Grand Conquest' : '')
            )
            : 'Progress unavailable';

        copy.append(
            el(
                'p',
                (label ? label + ' · ' : '') + info,
                'small'
            )
        );

        const line = el('div', null, 'meta9');

        if (annual) {
            const bar = el('progress', null, 'progress9');

            bar.max = p.total;
            bar.value = Math.min(p.done, p.total);

            copy.append(bar);

            const joined = annual.joined.some(
                x => x.track === key && x.active
            );

            const b = el(
                'button',
                joined ? 'Pause' : 'Join',
                'gloss secondary'
            );

            const mode=launchMode('annual','annual:'+key);
            if(mode!=='open')copy.append(el('p',mode==='preview'?'Read-only preview':'Participation closed','small'));
            b.disabled=mode!=='open';
            if(b.disabled)b.title=launchMessage('annual','annual:'+key);
            b.onclick = async () => {
                if(launchMode('annual','annual:'+key)!=='open')return;
                b.disabled = true;

                try {
                    await joinTrack(access.user, key, !joined);

                    annual = await getAnnual(access.user);

                    render();

                } catch (e) {
                    $('notice').textContent = e.message;

                    b.disabled = false;
                }
            };

            line.append(b);
        }

        if(launchMode('annual','annual:'+key)!=='closed')line.append(
            link(
                group.length === 2
                    ? 'Open ' + label
                    : 'Open',
                'annual-tracker.html?track='
                    + encodeURIComponent(key)
            )
        );

        copy.append(line);
    }

    c.append(copy);

    return c;
}

// ========================================
// ACTIVITY CALENDAR
// ========================================

function calendar() {
    const [y, m] = displayMonth.split('-').map(Number);

    const d = new Date(Date.UTC(y, m - 1, 1));

    $('calendarTitle').textContent = d.toLocaleString(
        'en-US',
        {
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC'
        }
    );

    $('calendar').replaceChildren();

    for (const day of ['S', 'M', 'T', 'W', 'T', 'F', 'S']) {
        $('calendar').append(
            el('span', day, 'dow')
        );
    }

    for (let i = 0; i < d.getUTCDay(); i++) {
        $('calendar').append(el('span', ''));
    }

    for (
        let i = 1;
        i <= new Date(Date.UTC(y, m, 0)).getUTCDate();
        i++
    ) {
        const key =
            displayMonth + '-' + String(i).padStart(2, '0');

        $('calendar').append(
            el(
                'span',
                i,
                key === today ? 'today' : ''
            )
        );
    }
}

// ========================================
// RENDER ACTIVITY HUB
// ========================================

function render() {
    mountActivityNav($('subnav'), tab);

    const cards = $('cards');

    cards.replaceChildren();

    $('windowTitle').textContent =
        tab === 'annual' ? 'Annual reading challenges' :
        tab === 'bimonthly' ? 'Chapter programs' :
        tab === 'monthly' ? 'Monthly challenges' :
        'Explore activities';

    cards.classList.toggle(
        'annual-gallery',
        tab === 'annual'
    );

    $('annualSummary').hidden = tab !== 'annual';
    $('rewardPanel').hidden = tab !== 'annual';
    $('calendarPanel').hidden = tab === 'annual';
    $('chapterPanel').hidden = tab === 'annual';

    $('hubTitle').textContent =
        tab === 'annual' ? 'The Reading Edit | 2027' :
        tab === 'monthly' ? 'Monthly Activities' :
        tab === 'bimonthly' ? 'BiMonthly Programs' :
        'Activity Hub™';

    $('hubCaption').textContent =
        tab === 'annual'
            ? 'Your personal annual reading challenge collection.'
            : tab === 'bimonthly'
                ? 'Choose your next Chapter adventure.'
                : tab === 'monthly'
                    ? 'Choose your monthly adventure.'
                    : 'Your next bookish adventure awaits.';

    if(tab==='monthly')void showMonthlyHubTheme($('hubCaption'));

    // ANNUAL ACTIVITIES TAB

    if (tab === 'annual') {
        for (const group of CARD_GROUPS) {
            cards.append(annualCard(group));
        }

        if (annual) {
            const ps = Object.keys(TRACKS).map(k =>
                progress(
                    k,
                    annual.entries.filter(e => e.track === k),
                    annual.prompts
                )
            );

            $('finishedCount').textContent =
                annual.reads.length;

            $('joinedCount').textContent =
                annual.joined.filter(x => x.active).length;

            $('completedCount').textContent =
                ps.filter(p => p.done >= p.total).length;

            $('myProgress').hidden = false;

            const active = annual.joined.filter(
                x => x.active
            );

            const joinedPs = active.map(x =>
                progress(
                    x.track,
                    annual.entries.filter(
                        e => e.track === x.track
                    ),
                    annual.prompts
                )
            );

            const n = joinedPs.reduce(
                (s, p) => s + Math.min(p.done, p.total),
                0
            );

            const den = joinedPs.reduce(
                (s, p) => s + p.total,
                0
            );

            $('overallProgress').value =
                den ? Math.round(n / den * 100) : 0;

            $('progressText').textContent =
                den
                    ? n + ' / ' + den + ' joined tracker milestones'
                    : 'No trackers joined yet.';
        }

    } else {

        // MAIN HUB, MONTHLY & BIMONTHLY TABS

        const filtered = rows.filter(r =>
            tab === 'bimonthly'
                ? r.frequency === 'every_two_months'
                : tab === 'monthly'
                    ? r.frequency === 'monthly'
                    : true
        );

        for (const r of filtered) {

            // Avoid duplicate generic cards for annual trackers.
            // Preserve Dreambook and other custom activities.

            if (
                tab === 'hub' &&
                isDedicatedAnnual(r)
            ) {
                continue;
            }

            cards.append(portal(r));
        }

        // Reuse the working annual tracker cards on the main hub.

        if (tab === 'hub') {
            for (const group of CARD_GROUPS) {
                cards.append(annualCard(group));
            }
        }

        if (!filtered.length && tab !== 'hub') {
            cards.append(
                el(
                    'p',
                    'No published activities in this category.',
                    'panel'
                )
            );
        }
    }

    // LEGACY PUBLISHED BOARDS

    $('legacy').hidden =
        tab === 'annual' || !legacy.length;

    $('legacyCards').replaceChildren();

    if (!$('legacy').hidden) {
        for (const r of legacy) {
            const c = el('div', null, 'panel');

            c.append(el('h3', r.title));

            appendCardInfo(
                c,
                'Participation not specified',
                'Published board',
                r.challenge_type === 'bingo'
                    ? 'Open the published bingo reading and activity board.'
                    : 'Open the published A–Z reading board.'
            );

            const mode=String(r.start_date||'').startsWith('2027')?launchMode('monthly','legacy:'+r.id):'open';
            if(mode==='open')c.append(
                link(
                    'Open published board',
                    (
                        r.challenge_type === 'bingo'
                            ? 'bingo.html'
                            : 'az.html'
                    )
                    + '?challenge='
                    + encodeURIComponent(r.id)
                )
            );

            if(mode!=='open')c.append(el('p',mode==='preview'?'Read-only preview · board participation is locked.':'Participation closed.','small'));
            $('legacyCards').append(c);
        }
    }
}

// ========================================
// INITIALIZE ACTIVITY HUB
// ========================================

$('closeDetails').onclick = () =>
    $('activityDetails').close();

try {
    access = await requireAccess();

    if (access) {
        $('app').hidden = false;
        $('accessMessage').hidden = true;
        $('hqLink').hidden = !access.admin;
        await refreshLaunch();
        watchLaunch(tab==='monthly'?'monthly':tab==='bimonthly'?'bimonthly':'annual');

        calendar();

        const r = await db
            .from('tbb_activities')
            .select(
                'id,title,frequency,description,rules,starts_on,ends_on,destination_url,resource_url,artwork_url,accent_color,chapter_title,display_order'
            )
            .eq('status', 'published')
            .order('display_order');

        preview = !!r.error || !r.data?.length;

        rows = preview
            ? planning
            : r.data.filter(x =>
                (!x.ends_on || x.ends_on >= today || kind(x) === 'alphabet') && !(kind(x)==='bingo' && /frost/i.test(x.title||'') && ((x.starts_on||'').startsWith('2026-12') || (x.ends_on||'').startsWith('2026-12') || (!x.starts_on && !x.ends_on)))
            );

        if (preview) {
            $('notice').textContent =
                'Planning preview — published activities are unavailable.';

        } else {
            const group=tab==='monthly'?'monthly':tab==='bimonthly'?'bimonthly':'annual';
            $('notice').textContent=launchMessage(group);
        }

        const old = await db
            .from('tbb_challenges')
            .select(
                'id,title,challenge_type,start_date,end_date'
            )
            .in('challenge_type', ['bingo', 'az'])
            .eq('status', 'published')
            .eq('is_template', false)
            .order('start_date');

        if (!old.error) {
            legacy = (old.data || []).filter(
                r => (!r.end_date || r.end_date >= today) && !(r.challenge_type==='bingo' && /frost/i.test(r.title||'') && ((r.start_date||'').startsWith('2026-12') || (r.end_date||'').startsWith('2026-12') || (!r.start_date && !r.end_date)))
            );
        }

        // Load personal annual progress on both views.

        if (tab === 'annual' || tab === 'hub') {
            try {
                annual = await getAnnual(access.user);

            } catch (e) {
                $('notice').textContent =
                    'Annual trackers are not connected yet. Phase 09F migration required.';
            }
        }

        render();
    }

} catch (e) {
    $('accessMessage').textContent = e.message;
    $('notice').textContent = e.message;
}
