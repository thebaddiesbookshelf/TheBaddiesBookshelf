import { db, logout, getAccess } from './auth.js';

  const $ = id => document.getElementById('hqstaff-' + id);

  const status = text => {
    $('status').textContent = text;
  };

  const node = (tag, text, cls) => {
    const el = document.createElement(tag);

    if (text !== undefined) {
      el.textContent = text;
    }

    if (cls) {
      el.className = cls;
    }

    return el;
  };

  const fmt = value =>
    value ? new Date(value).toLocaleString() : '—';

  const commonsNames = {
    baddie_central: '💗 Baddie Central™',
    junior_central: '🎀 Junior Central™',
    after_dark: '🖤 After Dark™'
  };

  let allowed = false;
  let reports = [];
  let currentFilter = 'all';

  function renderReports() {
    const queue = $('queue');
    queue.replaceChildren();

    const visible = reports.filter(report =>
      currentFilter === 'all' ||
      report.commons_id === currentFilter
    );

    if (!visible.length) {
      queue.append(
        node(
          'p',
          'No open reports in this selection right now.',
          'muted'
        )
      );
      return;
    }

    for (const report of visible) {
      const card = node('article', undefined, 'report');

      const commons = node(
        'span',
        commonsNames[report.commons_id] || 'Unknown Commons',
        'commons-tag'
      );

      const heading = node(
        'h3',
        `Report: ${report.reason}`
      );

      const meta = node(
        'small',
        `Submitted ${fmt(report.reported_at)} · ${report.status}`,
        'report-meta'
      );

      const description = node(
        'p',
        report.comment_hidden
          ? 'Comment already hidden'
          : 'Reported comment:',
        'muted'
      );

      const content = node(
        'div',
        report.comment_body,
        'body'
      );

      const actions = node('div');

      const options = [
        ['Hide comment & resolve', 'hide_comment'],
        ['Resolve without hiding', 'resolve_report'],
        ['Dismiss report', 'dismiss_report']
      ];

      for (const [label, action] of options) {
        const button = node('button', label);
        button.type = 'button';

        button.onclick = async () => {
          if (!confirm(
            `${label}?\n\nCommons: ${
              commonsNames[report.commons_id]
            }\n\nThis action is recorded.`
          )) {
            return;
          }

          for (const item of actions.querySelectorAll('button')) {
            item.disabled = true;
          }

          const { error } = await db.rpc(
            'tbb_staff_moderate_report',
            {
              target_report_id: report.report_id,
              moderation_action: action
            }
          );

          if (error) {
            status(error.message);

            for (const item of actions.querySelectorAll('button')) {
              item.disabled = false;
            }

            return;
          }

          await load();
          await loadHistory();
        };

        actions.append(button);
      }

      card.append(
        commons,
        heading,
        meta,
        description,
        content,
        actions
      );

      queue.append(card);
    }
  }

  async function load() {
    if (!allowed) return;

    status('Loading reports…');

    const { data, error } = await db.rpc(
      'tbb_staff_report_queue'
    );

    if (error) {
      status(error.message);
      return;
    }

    reports = Array.isArray(data) ? data : [];

    status(
      `${reports.length} open report(s) available for staff review.`
    );

    renderReports();
  }

  async function loadHistory() {
    if (!allowed) return;

    const { data, error } = await db.rpc(
      'tbb_staff_my_history'
    );

    const history = $('history');
    history.replaceChildren();

    if (error) {
      history.textContent = error.message;
      return;
    }

    if (!data?.length) {
      history.append(
        node('p', 'No moderation actions yet.', 'muted')
      );
      return;
    }

    for (const item of data) {
      history.append(
        node(
          'p',
          `${fmt(item.created_at)} · ${
            item.action.replaceAll('_', ' ')
          }`,
          'muted'
        )
      );
    }
  }

  $('filters').addEventListener('click', event => {
    const button = event.target.closest('button[data-filter]');

    if (!button) return;

    currentFilter = button.dataset.filter;

    for (const item of $('filters').querySelectorAll('button')) {
      item.classList.toggle('active', item === button);
    }

    renderReports();
  });

  $('refresh').onclick = async () => {
    await load();
    await loadHistory();
  };



  export async function loadStaffDesk() { try { const access = await getAccess();

    if (!access.user) {
      location.replace('login.html');
    } else if (access.status !== 'approved') {
      status('Your membership is not approved.');
    } else {
      const { data, error } = await db.rpc(
        'tbb_is_staff_moderator'
      );

      if (error) throw error;

      if (!access.admin) {
        status(
          'Staff role required. This page is not available to your account.'
        );
      } else {
        allowed = true;

        $('desk').hidden = false;
        $('historyPanel').hidden = false;

        await load();
        await loadHistory();
      }
    }
  } catch (err) {
    status(err.message || 'Could not verify access.');
  }

}
