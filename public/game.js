const $ = id => document.getElementById(id);
const canvas = $('canvas');
const pen = canvas.getContext('2d');
let session = null;
let state = null;
let activePointer = null;
let strokes = [];
let previewDirty = false;
let syncing = false;
let busy = false;
let poll = null;

function resetCanvas() {
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.strokeStyle = pen.fillStyle = '#21182c';
  pen.lineCap = pen.lineJoin = 'round';
  pen.lineWidth = 7;
  strokes = [];
  previewDirty = false;
  activePointer = null;
}

function point(event) {
  const bounds = canvas.getBoundingClientRect();
  return [
    Math.round(Math.min(canvas.width, Math.max(0, (event.clientX - bounds.left) * canvas.width / bounds.width))),
    Math.round(Math.min(canvas.height, Math.max(0, (event.clientY - bounds.top) * canvas.height / bounds.height))),
  ];
}

canvas.addEventListener('pointerdown', event => {
  if (busy || activePointer !== null || event.button !== 0) return;
  activePointer = event.pointerId;
  canvas.setPointerCapture(activePointer);
  const [x, y] = point(event);
  pen.beginPath();
  pen.arc(x, y, pen.lineWidth / 2, 0, 2 * Math.PI);
  pen.fill();
  pen.beginPath();
  pen.moveTo(x, y);
  strokes.push([[x], [y]]);
  previewDirty = true;
});
canvas.addEventListener('pointermove', event => {
  if (event.pointerId !== activePointer) return;
  const [x, y] = point(event);
  const [xs, ys] = strokes.at(-1);
  if (Math.hypot(x - xs.at(-1), y - ys.at(-1)) < 3) return;
  xs.push(x);
  ys.push(y);
  previewDirty = true;
  pen.lineTo(x, y);
  pen.stroke();
  pen.beginPath();
  pen.moveTo(x, y);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(name, event => {
    if (event.pointerId === activePointer) activePointer = null;
  });
}

async function request(path, data, token) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (data) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method: data ? 'POST' : 'GET',
    headers,
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

function renderSketch(preview, strokes) {
  const ink = preview.getContext('2d');
  ink.clearRect(0, 0, preview.width, preview.height);
  ink.strokeStyle = ink.fillStyle = '#302246';
  ink.lineWidth = 9;
  ink.lineCap = ink.lineJoin = 'round';
  for (const [xs, ys] of strokes) {
    ink.beginPath();
    if (xs.length === 1) {
      ink.arc(xs[0], ys[0], ink.lineWidth / 2, 0, 2 * Math.PI);
      ink.fill();
    } else {
      ink.moveTo(xs[0], ys[0]);
      for (let i = 1; i < xs.length; i++) ink.lineTo(xs[i], ys[i]);
      ink.stroke();
    }
  }
}

function drawingPreview(strokes, label) {
  const tile = document.createElement('div');
  tile.className = 'drawing-tile';
  if (!strokes) {
    tile.textContent = 'No drawing submitted';
    return tile;
  }
  const preview = document.createElement('canvas');
  preview.width = canvas.width;
  preview.height = canvas.height;
  preview.setAttribute('role', 'img');
  preview.setAttribute('aria-label', label);
  renderSketch(preview, strokes);
  tile.append(preview);
  return tile;
}

function showGallery(result) {
  const gallery = $('gallery');
  const row = () => {
    const element = document.createElement('div');
    element.className = 'gallery-row';
    gallery.append(element);
    return element;
  };
  const text = (tag, value) => {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  };
  gallery.replaceChildren();
  row().append(text('strong', result.you), text('span', ''), text('strong', result.opponent));
  result.results.forEach(({ prompt, you, opponent }, index) => {
    const caption = text('div', '');
    caption.className = 'gallery-prompt';
    caption.append(text('span', `Round ${index + 1}`), text('strong', prompt));
    row().append(
      drawingPreview(you, `${result.you}’s drawing for ${prompt}`),
      caption,
      drawingPreview(opponent, `${result.opponent}’s drawing for ${prompt}`),
    );
  });
}

function show(next) {
  if (state?.status === 'finished' && next.status !== 'finished') return;
  if (next.duo && state?.duo && next.duo.revision < state.duo.revision) return;
  if (state && next.round < state.round) return;
  const changed = next.duo && JSON.stringify(next) !== JSON.stringify(state);
  if (state?.round !== next.round || state?.status !== next.status) resetCanvas();
  state = next;
  $('lobby').hidden = true;
  $('waiting').hidden = next.status !== 'waiting';
  $('race').hidden = Boolean(next.duo) || next.status !== 'playing';
  $('finish').hidden = Boolean(next.duo) || next.status !== 'finished';
  $('duo-game').hidden = !next.duo || next.status === 'waiting';
  if (next.status === 'waiting') $('room-code').textContent = next.code;
  if (next.duo) {
    if (changed && next.status !== 'waiting') renderDuoGame($('duo-content'), next, sendMove);
    if (next.status === 'finished') clearInterval(poll);
    return;
  }
  if (next.status === 'playing') {
    $('challenge').textContent = 'Draw ' + (/^[aeiou]/.test(next.prompt) ? 'an ' : 'a ') + next.prompt;
    $('round').textContent = `Round ${next.round + 1} of 3`;
    $('progress').textContent = `You completed ${next.round}/3 · ${next.opponent} completed ${next.opponentRound}/3`;
    const partnerStrokes = next.opponentPreview ?? [];
    $('partner-label').textContent = `${next.opponent}’s live drawing · Round ${next.opponentRound + 1}`;
    $('partner-empty').hidden = partnerStrokes.length > 0;
    renderSketch($('partner-canvas'), partnerStrokes);
  }
  if (next.status === 'finished') {
    clearInterval(poll);
    $('finish-title').textContent = next.won ? 'You won!' : next.winner + ' won!';
    $('finish-copy').textContent = next.winner + ' completed all three drawings first.';
    showGallery(next);
  }
}

async function sendMove(move) {
  if (busy) return;
  busy = true;
  $('duo-feedback').textContent = '';
  try {
    show(await request(session.path + '/move', move, session.token));
  } catch (error) {
    $('duo-feedback').textContent = error.message || 'Couldn’t send your move. Try again.';
  } finally {
    busy = false;
  }
}

$('room-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const buttons = [...form.querySelectorAll('button')];
  const join = event.submitter?.value === 'join';
  const code = $('code').value.trim().toUpperCase();
  if (join && !/^[A-Z2-9]{6}$/.test(code)) {
    $('lobby-message').textContent = 'Enter your partner’s six-character room code.';
    $('code').focus();
    return;
  }
  buttons.forEach(button => { button.disabled = true; });
  $('lobby-message').textContent = '';
  try {
    const game = new FormData(form).get('game');
    const entered = await request(join ? '/api/join' : '/api/rooms', { name: $('name').value, code, game });
    session = { token: entered.token, path: '/api/rooms/' + entered.state.code };
    show(entered.state);
    poll = setInterval(async () => {
      if (busy || syncing) return;
      syncing = true;
      const draft = state?.status === 'playing' && previewDirty ? { round: state.round, strokes } : null;
      if (draft) previewDirty = false;
      try {
        const next = await request(session.path + (draft ? '/preview' : ''), draft, session.token);
        if (!busy) show(next);
      } catch (error) {
        if (draft && state?.round === draft.round && error.status !== 400) previewDirty = true;
        if (error.status === 404) {
          clearInterval(poll);
          $('waiting').hidden = $('race').hidden = $('duo-game').hidden = true;
          $('lobby').hidden = false;
          state = null;
          $('lobby-message').textContent = error.message;
        }
      } finally {
        syncing = false;
      }
    }, 350);
  } catch (error) {
    $('lobby-message').textContent = error.message;
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
});

$('clear').addEventListener('click', () => {
  resetCanvas();
  previewDirty = true;
  $('feedback').textContent = '';
});
$('check').addEventListener('click', async () => {
  const feedback = $('feedback');
  if (!strokes.length) {
    feedback.textContent = 'Draw something first, then check it.';
    return;
  }
  busy = $('check').disabled = $('clear').disabled = true;
  feedback.textContent = 'Looking at your drawing…';
  try {
    const result = await request(session.path + '/draw', {
      round: state.round,
      strokes,
    }, session.token);
    show(result.state);
    feedback.textContent = result.accepted ? 'That matches! Draw the next prompt.'
      : result.guess === 'unknown' ? 'I couldn’t recognize that yet. Add more detail and try again.'
      : `I saw ${result.guess}. Add more detail and try again.`;
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    busy = $('check').disabled = $('clear').disabled = false;
  }
});
$('again').addEventListener('click', () => location.reload());
