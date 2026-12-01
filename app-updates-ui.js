(() => {
  async function request(action, app) {
    const response = await fetch('/api/apps/' + action, app ? {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({id: app.id, scope: app.scope})
    } : {cache: 'no-store'});
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data;
  }

  async function bind() {
    const root = document.querySelector('#installed-apps');
    if (!root) return;
    root.textContent = 'Finding installed apps…';
    try {
      const data = await request('installed');
      root.textContent = data.apps.length ? '' : 'No Flatpak apps installed';
      for (const app of data.apps) {
        const row = document.createElement('div');
        row.className = 'setting-row';
        const name = document.createElement('span');
        name.textContent = app.name + ' · ' + app.scope;
        const actions = document.createElement('span');
        const status = document.createElement('small');
        for (const [action, label] of [['update', 'Update'], ['launch', 'Launch']]) {
          const button = document.createElement('button');
          button.className = 'text-action';
          button.textContent = label;
          button.onclick = async () => {
            for (const control of actions.querySelectorAll('button')) control.disabled = true;
            status.textContent = action === 'update' ? 'Updating…' : 'Launching…';
            try {
              await request(action, app);
              status.textContent = action === 'update' ? 'Up to date' : 'Launch requested';
            } catch (error) {
              status.textContent = error.message;
            } finally {
              for (const control of actions.querySelectorAll('button')) control.disabled = false;
            }
          };
          actions.append(button);
        }
        actions.append(status);
        row.append(name, actions);
        root.append(row);
      }
    } catch (error) {
      root.textContent = error.message;
    }
  }

  window.NavAppUpdates = {bind};
})();
