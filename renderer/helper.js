(() => {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const workerId = params.get('id') || '';
  const initialRole = params.get('role') || 'coder';
  const initialName = params.get('name') || 'Helper';
  const initialRoleLabel = params.get('label') || initialRole;
  const initialAccent = params.get('accent') || '#5b9dff';

  const canvas = document.getElementById('helper-canvas');
  const nameEl = document.getElementById('helper-name');
  const roleEl = document.getElementById('helper-role');
  const stepEl = document.getElementById('helper-step');
  const bubble = document.getElementById('bubble');
  const pinBtn = document.getElementById('pin-btn');
  const closeBtn = document.getElementById('close-btn');

  nameEl.textContent = initialName;
  nameEl.style.color = initialAccent;
  roleEl.textContent = initialRoleLabel;
  bubble.style.borderColor = `${initialAccent}66`;

  const creature = new window.HolographicOrb(canvas, { role: initialRole });
  creature.setState('thinking');
  creature.start();

  const api = window.helperAPI;
  let pinned = false;
  let ignoreActive = null;

  document.addEventListener('pointermove', (e) => {
    const over = Boolean(e.target && e.target.closest && e.target.closest('.interactive'));
    const shouldIgnore = !over;
    if (shouldIgnore !== ignoreActive) {
      ignoreActive = shouldIgnore;
      if (api) api.setIgnoreMouse(shouldIgnore);
    }
  });

  pinBtn.addEventListener('click', () => {
    pinned = !pinned;
    pinBtn.classList.toggle('pinned', pinned);
    if (api) api.pinWorker(workerId, pinned);
  });

  closeBtn.addEventListener('click', () => {
    if (api) api.dismissWorker(workerId);
  });

  if (api && api.onUpdate) {
    api.onUpdate((w) => {
      if (!w) return;
      nameEl.textContent = w.name || initialName;
      stepEl.textContent = w.step || (w.status === 'done' ? 'Done!' : 'Working...');
      stepEl.title = w.result || w.step || '';
      pinned = Boolean(w.pinned);
      pinBtn.classList.toggle('pinned', pinned);
      if (w.role) creature.setRole(w.role);
      creature.setState(w.state || (w.status === 'done' ? 'speaking' : 'thinking'));
      if (w.status === 'done') creature.spawnPulse(0.8);
    });
  }
  if (api && api.onAppearance) {
    api.onAppearance((appearance) => {
      creature.setCustomAppearance(appearance || null);
      if (appearance) creature.spawnPulse(0.6);
    });
  }
})();
