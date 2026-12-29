import { db } from './auth.js';

const $ = id => document.getElementById(id);

let initialized = false;
let roles = [];
let selected = null;
let catalogPage = 0;
let memberPage = 0;
let members = [];
let busy = false;
let searchSerial = 0;

const symbols = {
    crown: '♛',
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

function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
}

function status(id, message, error = false) {
    $(id).textContent = message;
    $(id).style.color = error ? '#ff9eaa' : '#f3bde0';
}

async function rpc(name, args = {}) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
}

function badge(role) {
    const icon = role.role_key === 'founder'
        ? symbols.crown
        : role.icon === 'crown'
            ? symbols.star
            : symbols[role.icon] || symbols.star;

    const item = el('span', `${icon} ${role.label}`, 'rd-badge');
    item.style.color = /^#[0-9a-f]{6}$/i.test(role.color)
        ? role.color : '#ff8acd';
    return item;
}

function button(label, handler) {
    const btn = el('button', label);
    btn.type = 'button';
    btn.onclick = handler;
    return btn;
}

function pager(container, page, total, size, changePage) {
    container.replaceChildren();

    const pages = Math.max(1, Math.ceil(total / size));
    if (pages <= 1) return;

    const prev = button('Previous', () => changePage(page - 1));
    const next = button('Next', () => changePage(page + 1));

    prev.disabled = page <= 0;
    next.disabled = page >= pages - 1;

    container.append(prev, el('span', `Page ${page + 1} of ${pages}`), next);
}

async function loadRoles() {
    roles = await rpc('tbb_rd_list_roles_verified') || [];
    renderCatalog();
    if (selected) renderSelected();
}

function renderCatalog() {
    const grid = $('rdCatalog');
    grid.replaceChildren();

    catalogPage = Math.min(catalogPage, Math.max(0, Math.ceil(roles.length / 6) - 1));

    for (const role of roles.slice(catalogPage * 6, catalogPage * 6 + 6)) {
        const card = el('article', undefined, 'rd-card');

        card.append(
            badge(role),
            el('p', `${role.member_count || 0} assigned Baddies`),
            el('p', role.protected
                ? 'Protected system role'
                : role.active ? 'Active custom role' : 'Retired role')
        );

        if (role.description) card.append(el('p', role.description));

        if (!role.protected) {
            card.append(button('Edit Role', () => editRole(role)));
        }

        grid.append(card);
    }

    pager($('rdCatalogPager'), catalogPage, roles.length, 6, page => {
        catalogPage = page;
        renderCatalog();
    });
}

function editRole(role = null) {
    $('rdEditKey').value = role?.role_key || '';
    $('rdEditorTitle').textContent = role ? 'Edit Role' : 'Create Role';
    $('rdRoleName').value = role?.label || '';
    $('rdDescription').value = role?.description || '';
    $('rdColor').value = role?.color || '#ff8acd';
    $('rdIcon').value = role?.icon || 'heart';
    $('rdShowProfile').checked = role?.show_profile ?? true;
    $('rdActive').checked = role?.active ?? true;
    $('rdRoleForm').hidden = false;
    $('rdRoleName').focus();
}

async function saveRole(event) {
    event.preventDefault();
    if (busy) return;

    const key = $('rdEditKey').value || null;
    const name = $('rdRoleName').value.trim();
    const active = $('rdActive').checked;

    if (roles.some(r => r.role_key !== key &&
        r.label.trim().toLowerCase() === name.toLowerCase())) {
        status('rdManageStatus', 'This role name already exists.', true);
        return;
    }

    if (key && !active && !confirm(
        'Retire this role? Its existing assignment history will be preserved.'
    )) return;

    busy = true;

    try {
        await rpc('tbb_rd_save_role', {
            p_role_key: key,
            p_label: name,
            p_description: $('rdDescription').value.trim(),
            p_color: $('rdColor').value,
            p_icon: $('rdIcon').value,
            p_show_profile: $('rdShowProfile').checked,
            p_active: active
        });

        $('rdRoleForm').hidden = true;
        await loadRoles();
        status('rdManageStatus', 'Role saved successfully.');
    } catch (error) {
        status('rdManageStatus', error.message, true);
    } finally {
        busy = false;
    }
}

async function searchMembers() {
    const serial = ++searchSerial;
    status('rdAssignStatus', 'Searching Baddies...');

    try {
        const result = await rpc('tbb_rd_search_members_verified', {
            p_search: $('rdSearch').value.trim()
        });

        if (serial !== searchSerial) return;

        members = result || [];
        memberPage = 0;

        renderMembers();

        if (selected) {
            selected = members.find(m => m.user_id === selected.user_id) || null;
            renderSelected();
        }

        status('rdAssignStatus', members.length
            ? `${members.length} matching Baddies. Select a Baddie.`
            : 'No matching Baddies found.');
    } catch (error) {
        status('rdAssignStatus', error.message, true);
    }
}

function renderMembers() {
    const list = $('rdMembers');
    list.replaceChildren();

    for (const member of members.slice(memberPage * 5, memberPage * 5 + 5)) {
        const name = member.display_name || 'Baddie';

        const btn = button(
            `${name}${member.username ? ' (@' + member.username + ')' : ''}`,
            () => {
                selected = member;
                $('rdReason').value = '';
                renderSelected();
            }
        );

        list.append(btn);
    }

    const controls = el('div', undefined, 'rd-search');
    pager(controls, memberPage, members.length, 5, page => {
        memberPage = page;
        renderMembers();
    });

    list.append(controls);
}

function renderSelected() {
    const panel = $('rdSelectedMember');
    panel.hidden = !selected;
    if (!selected) return;

    $('rdMemberName').textContent = selected.display_name || 'Baddie';

    const list = $('rdMemberRoles');
    list.replaceChildren();

    const held = selected.role_keys || [];
    const ageLabel = group => group === 'adult' ? 'Grown Baddie (18+)' : group === 'junior' ? 'Junior Baddie (17 & under)' : 'Not verified';
    const declaration = selected.declared_age_group ? ageLabel(selected.declared_age_group) : 'Not provided';
    list.append(el('p', 'Verified age role: ' + ageLabel(selected.verified_age_group) + ' · Signup declaration: ' + declaration, 'hq-small'));

    for (const key of held) {
        const role = roles.find(r => r.role_key === key);
        if (!role) continue;

        const row = el('div', undefined, 'rd-role-row');
        row.append(badge(role));

        if (!['founder', 'admin'].includes(key)) {
            row.append(button('Remove Role', () => changeRole(key, false)));
        } else {
            row.append(el('small', 'Protected'));
        }

        list.append(row);
    }

    const select = $('rdAssignRole');
    select.replaceChildren(new Option('Select a role', ''));

    for (const role of roles) {
        if (!role.active || held.includes(role.role_key)) continue;
        if (role.role_key === 'admin') continue;

        if (role.role_key === 'founder' &&
            (!held.includes('admin') || Number(role.member_count) > 0)) continue;

        select.add(new Option(role.label, role.role_key));
    }
}

async function changeRole(key, add) {
    if (busy || !selected || !key) return;

    const reason = $('rdReason').value.trim();

    if (reason.length < 5) {
        status('rdAssignStatus', 'Enter an administrative reason first.', true);
        return;
    }

    const role = roles.find(r => r.role_key === key);
    if (!role) return;

    const target = selected.user_id;
    const name = selected.display_name || 'Baddie';

    const action = add ? 'Assign' : 'Remove';

    const extra = key === 'founder'
        ? '\n\nFounder is exclusive and cannot be removed through this desk.'
        : '';

    if (key === 'adult' || key === 'junior') {
        const message = add
            ? key === 'adult'
                ? 'Confirm that you have verified this Baddie is 18 or older. Do not rely on their signup declaration alone. This unlocks adult-only Commons and other age-restricted features.'
                : 'Confirm that you have verified this Baddie belongs in the Junior age group. Adult-only Commons access will be blocked.'
            : 'Removing this verified age role returns the account to unverified and blocks Commons access until reverified.';
        if (!confirm(message + '\n\n' + action + ' ' + role.label + ' for ' + name + '? Existing optional lounge memberships will reset.')) return;
    } else if (!confirm(`${action} ${role.label} for ${name}?${extra}`)) return;

    busy = true;

    try {
        await rpc(['adult','junior'].includes(key) ? 'tbb_rd_set_age_role' : 'tbb_rd_set_role', {
            p_user_id: target,
            p_role_key: key,
            p_add: add,
            p_reason: reason
        });

        $('rdReason').value = '';
        await searchMembers();
        await loadRoles();

        $('roleRefreshGrants')?.click();

        status('rdAssignStatus',
            add ? 'Role assigned successfully.' : 'Role removed successfully.');
    } catch (error) {
        status('rdAssignStatus', error.message, true);
    } finally {
        busy = false;
    }
}

export async function initRoleManagement() {
    if (!initialized) {
        initialized = true;

        $('rdCreateRole').onclick = () => editRole();
        $('rdCancel').onclick = () => {
            $('rdRoleForm').hidden = true;
        };

        $('rdRoleForm').addEventListener('submit', saveRole);

        $('rdSearchForm').addEventListener('submit', event => {
            event.preventDefault();
            void searchMembers();
        });

        $('rdAddRole').onclick = () => {
            void changeRole($('rdAssignRole').value, true);
        };

        for (const id of ['roleManage','roleAssign']) {
            document.querySelector(`[data-refine-tab="${id}"]`)
                ?.addEventListener('click', () => {
                    loadRoles().catch(error => {
                        status(
                            id === 'roleManage' ? 'rdManageStatus' : 'rdAssignStatus',
                            error.message,
                            true
                        );
                    });
                });
        }
    }

    try {
        await loadRoles();
    } catch (error) {
        status('rdManageStatus', error.message, true);
        status('rdAssignStatus', error.message, true);
    }
}