(() => {
  const PLAYER = '#dv-web-player';
  const SURFACE = '.atvwebplayersdk-video-surface';
  const sessions = new WeakMap();
  let sessionNumber = 0;
  const RIGHT_BUTTONS = [
    'atvwebplayersdk-captions-toggle-button',
    'atvwebplayersdk-mute-toggle-button',
    'atvwebplayersdk-fullscreen-toggle-button',
  ].map((id) => `button#${id}`);
  const OTHER_BUTTONS = [
    'atvwebplayersdk-close-player-button',
    'atvwebplayersdk-play-pause-button',
    'atvwebplayersdk-skip-backward-button',
    'atvwebplayersdk-skip-forward-button',
  ].map((id) => `button#${id}`).join(',');

  function openSurface(document) {
    return [...document.querySelectorAll(`${PLAYER} ${SURFACE}`)].find((surface) => {
      // A closed overlay may remain in the DOM. Do not use control visibility
      // or geometry here: controls auto-hide and media can be replaced/loading.
      for (let node = surface; node; node = node.parentElement) {
        if (node.hidden || node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('inert')) return false;
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
      }
      return true;
    });
  }

  function visible(element) {
    if (!element?.isConnected || !element.getClientRects().length) return false;
    for (let node = element; node; node = node.parentElement) {
      if (node.hidden || node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('inert')) return false;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0') return false;
    }
    return true;
  }

  globalThis.StreamSleepTimer.platforms.register({
    id: 'prime-video',
    matches: (location) => location.hostname === 'www.primevideo.com',
    getPlaybackKey({ document, location }) {
      if (!openSurface(document)) {
        sessions.delete(document);
        return null;
      }
      // The player can open on any route. A detail ID helps detect title
      // changes, but must never be required to insert the timer.
      const title = location.pathname.match(/\/detail\/([a-zA-Z0-9]+)(?:\/|$)/)?.[1] ?? null;
      let session = sessions.get(document);
      if (!session) {
        session = { key: title ?? `prime-video-session:${++sessionNumber}`, title };
        sessions.set(document, session);
      } else if (title) {
        // Learning the first ID or losing it during navigation is not proof
        // of a new episode. Only a change between known IDs trips the guard.
        if (session.title && session.title !== title) session.key = title;
        session.title = title;
      }
      return session.key;
    },
    appearance: { iconSize: '1.5rem', controlSize: '2.75rem', controlPadding: '.625rem' },

    findPlayer({ document }) {
      const surface = openSurface(document);
      const player = surface?.closest(PLAYER);
      const video = surface?.querySelector('video');
      if (!video) return null;
      const controls = player.querySelector('.atvwebplayersdk-player-container');
      const buttons = RIGHT_BUTTONS.map((selector) => controls?.querySelector(selector)).filter(Boolean);
      // Subtitles and other native controls are not available for every title.
      // Two anchors still identify their common group without guessing from one.
      let group = buttons.length >= 2 ? buttons[0].parentElement : null;
      // Captions and volume have differently nested wrappers. Find their
      // shared right group without relying on generated CSS classes.
      while (group && group !== controls) {
        if (buttons.every((button) => group.contains(button))) break;
        group = group.parentElement;
      }
      if (group === controls || group?.querySelector(OTHER_BUTTONS)) group = null;
      // Controls may disappear while playback continues.
      return { video, root: player, mount: group ? { container: group } : null };
    },
    getEpisodeEnd({ video }) {
      const player = video?.closest(PLAYER);
      // The empty slot persists during normal playback. Require the observed
      // shown card and its next-content target, scoped to this video's player.
      const cards = player?.querySelectorAll(
        '.atvwebplayersdk-nextupcard-wrapper .atvwebplayersdk-nextupcard-show .atvwebplayersdk-nextupcard-button',
      ) ?? [];
      const signal = [...cards].find(visible);
      // The card starts the next content; "Hide" is not proven to cancel
      // autoplay. Click neither and let the shared pause guard hold playback.
      return signal ? { signal, cancelButton: null } : null;
    },
  });
})();
