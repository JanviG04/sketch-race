const duoTitles = { know: 'How Well Do You Know Me?', memory: 'Memory Match', same: 'Same Brain' };

function renderDuoGame(target, state, move) {
  const game = state.duo;
  const other = 1 - game.seat;
  const player = game.players[other];
  const priorFocus = document.activeElement;
  const priorMove = target.contains(priorFocus) ? priorFocus.dataset.move : null;
  target.replaceChildren();

  function text(tag, content, className) {
    const element = document.createElement(tag);
    element.textContent = content;
    if (className) element.className = className;
    target.append(element);
    return element;
  }
  function button(container, label, action, index, disabled = false) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.disabled = disabled;
    control.dataset.move = action + ':' + index;
    control.addEventListener('click', () => move({ action, index, revision: game.revision, round: game.round }));
    container.append(control);
    if (control.dataset.move === priorMove && !disabled) control.focus();
    return control;
  }

  text('h1', duoTitles[state.game]);
  if (state.difficulty === 'hard') text('p', 'Hard mode', 'score-line');
  if (state.game === 'same') text('p', `Matches together: ${game.scores[0]}/${game.totalRounds}`, 'score-line');
  else text('p', `You: ${game.scores[game.seat]} · ${player}: ${game.scores[other]}`, 'score-line');

  if (state.status === 'finished') {
    const score = game.scores[game.seat] - game.scores[other];
    text('h2', state.game === 'same' ? 'Your results' : score === 0 ? 'It’s a tie!' : score > 0 ? 'You won!' : `${player} won!`);
    if (state.game === 'same') text('p', `You picked the same answer in ${game.scores[0]} of ${game.totalRounds} rounds.`);
    const controls = text('div', '', 'actions');
    button(controls, state.replayReady ? 'Waiting for your partner…' : 'Play again', 'replay', undefined, state.replayReady);
    return;
  }

  if (state.game === 'memory') {
    text('p', `${game.scores[0] + game.scores[1]} of ${game.totalPairs} pairs found`);
    text('p', game.turn === game.seat ? 'Your turn · Flip two cards' : `${player} is choosing cards`);
    const board = text('div', '', game.totalPairs > 8 ? 'memory-board memory-hard' : 'memory-board');
    game.cards.forEach((icon, index) => {
      const matched = game.matched.includes(index);
      const card = button(board, icon ?? '♡', 'flip', index, !game.canFlip || icon !== null);
      card.className = matched ? 'card-matched' : icon === null ? 'card-down' : 'card-up';
      card.setAttribute('aria-label', `Card ${index + 1}, ${matched ? 'matched ' : ''}${icon ?? 'face down'}`);
    });
    return;
  }

  text('p', `Round ${game.round} of ${game.totalRounds}`);
  if (state.game === 'know') text('p', game.subject === game.seat
    ? 'Pick the answer that fits you.' : `Guess what ${player} will pick.`);
  text('h2', game.question);
  if (game.reveal) {
    text('p', `You picked ${game.options[game.reveal[game.seat]]}.`);
    text('p', `${player} picked ${game.options[game.reveal[other]]}.`);
    const matched = game.reveal[0] === game.reveal[1];
    text('strong', state.game === 'same' ? (matched ? 'Same answer!' : 'Different answers this round.')
      : matched ? 'Correct guess!' : 'Different answers this round.');
    const controls = text('div', '', 'actions');
    button(controls, game.ready ? 'Waiting for your partner…'
      : game.round === game.totalRounds ? 'See results' : 'Ready for next round', 'next', undefined, game.ready);
  } else if (game.submitted) {
    text('p', 'Answer saved. Waiting for your partner…');
  } else {
    const answers = text('div', '', 'answer-options');
    game.options.forEach((label, index) => button(answers, label, 'answer', index));
  }
}
