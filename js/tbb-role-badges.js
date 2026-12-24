import { db } from './auth.js';

const icons = {
    heart: '♥',
    star: '★',
    gem: '◆',
    'book-open': '▤',
    sparkles: '✦',
    shield: '◈',
    flower: '✿',
    moon: '☾',
    bookmark: '✧'
};

const containers = new WeakMap();

export async function fetchRoleBadges(ids) {
    const map = new Map();
    const unique = [...new Set(ids.filter(Boolean))];

    try {
        for (let i = 0; i < unique.length; i += 100) {
            const { data, error } = await db.rpc('tbb_rd_badges', {
                p_user_ids: unique.slice(i, i + 100)
            });

            if (error) throw error;

            for (const role of data || []) {
                if (!map.has(role.user_id)) {
                    map.set(role.user_id, []);
                }

                map.get(role.user_id).push(role);
            }
        }
    } catch (error) {
        console.warn('Website role badges unavailable:', error.message);
    }

    return map;
}

export function renderRoleBadges(nameElement, roles = []) {
    if (!nameElement) return;

    nameElement.dataset.tbbFounder = String(
        roles.some(role => role.role_key === 'founder')
    );

    let container = containers.get(nameElement);

    if (!container || !container.isConnected) {
        container = document.createElement('div');
        container.className = 'tbb-role-badge-row';
        nameElement.after(container);
        containers.set(nameElement, container);
    }

    container.replaceChildren();

    for (const role of roles) {
        const badge = document.createElement('span');
        badge.className = 'tbb-role-badge';

        const symbol = role.role_key === 'founder'
            ? '👑'
            : icons[role.icon] || '✦';

        badge.textContent = `${symbol} ${role.label}`;

        badge.style.color = /^#[0-9a-f]{6}$/i.test(role.color)
            ? role.color : '#ff8acd';

        if (role.role_key === 'founder') {
            badge.classList.add('tbb-founder-badge');
        }

        container.append(badge);
    }

    container.hidden = !roles.length;
}

export async function mountRoleBadges(nameElement, userId) {
    const roles = await fetchRoleBadges([userId]);
    renderRoleBadges(nameElement, roles.get(userId) || []);
}

export function renderSocialRoles(nameElement, roles = []) {
    if (!nameElement) return;

    nameElement.querySelectorAll('.tbb-social-roles')
        .forEach(node => node.remove());

    if (!roles.length) return;

    const container = document.createElement('span');
    container.className = 'tbb-social-roles';

    if (roles.some(role => role.role_key === 'founder')) {
        const crown = document.createElement('span');
        crown.textContent = '👑';
        crown.className = 'tbb-social-crown';
        crown.title = 'Founder of The Baddies Bookshelf';
        container.append(crown);
    }

    for (const role of roles) {
        const badge = document.createElement('span');
        badge.className = 'tbb-social-role';
        badge.textContent = role.label;
        badge.style.color = /^#[0-9a-f]{6}$/i.test(role.color)
            ? role.color : '#ff8acd';

        container.append(badge);
    }

    nameElement.append(container);
}