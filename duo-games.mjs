import { randomInt } from 'node:crypto';

const same = [
  ['Pick our ideal date night.', 'Movie and snacks', 'Dinner out', 'A night walk', 'Game night'],
  ['Pick a dessert to share.', 'Ice cream', 'Brownies', 'Cheesecake', 'Fruit'],
  ['Where would we go for a weekend?', 'Beach', 'Mountains', 'City', 'Stay home'],
  ['Pick a song vibe for us.', 'Romantic', 'Dance', 'Chill', 'Throwback'],
  ['Pick our perfect Sunday morning.', 'Sleep in', 'Breakfast date', 'Go outdoors', 'Make pancakes'],
];
const know = [
  ['What would {name} order on a snack run?', 'Popcorn', 'Fries', 'Chocolate', 'Ice cream'],
  ['What is {name}’s ideal weekend?', 'Sleeping in', 'Seeing friends', 'Traveling', 'Staying cozy'],
  ['Which surprise would {name} enjoy most?', 'Handwritten note', 'Favorite meal', 'Flowers', 'A day trip'],
  ['Which movie would {name} pick?', 'Comedy', 'Romance', 'Thriller', 'Animation'],
  ['How would {name} unwind after a long day?', 'Music', 'A walk', 'A nap', 'A call together'],
  ['Which season would {name} choose?', 'Spring', 'Summer', 'Autumn', 'Winter'],
];
const icons = ['🍓', '🌙', '🌷', '🧁', '🍒', '⭐', '🐱', '🌈'];
const hardIcons = [...icons, '🍉', '🌸', '🍰', '☀️'];
const hardSame = [
  ['Choose one long-distance tradition to keep.', 'Sunday calls', 'Shared playlists', 'Goodnight photos', 'Monthly letters', 'Movie nights', 'Surprise doodles'],
  ['What makes a great first day together after a trip?', 'Breakfast out', 'A long walk', 'Cooking together', 'Unpacking and resting', 'Visiting a favorite spot', 'An unplanned day'],
  ['Pick a small souvenir for us.', 'Postcard', 'Keychain', 'Photo strip', 'Local snack', 'Pressed flower', 'Fridge magnet'],
  ['Pick a rainy-day activity together.', 'Bake cookies', 'Solve a puzzle', 'Watch a series', 'Read together', 'Build a blanket fort', 'Make a playlist'],
  ['Pick one thing to save for our next trip.', 'Better view', 'Extra night', 'Special dinner', 'Local tour', 'Comfy travel', 'A surprise activity'],
  ['Choose a little gift to exchange.', 'Handmade card', 'Favorite snack', 'Tiny plant', 'Printed photo', 'Book', 'Matching keychains'],
  ['Pick a photo we would frame.', 'A candid laugh', 'A sunset selfie', 'First trip together', 'A silly photo booth shot', 'Matching outfits', 'A quiet breakfast'],
];
const hardKnow = [
  ['When {name} feels overwhelmed, what helps first?', 'A practical plan', 'A quiet break', 'Someone listening', 'A change of scenery', 'A comforting meal', 'A funny distraction'],
  ['What would {name} notice first in a new place?', 'The music', 'The lighting', 'Interesting people', 'The food smells', 'The decor', 'The view'],
  ['Which small gesture would mean most to {name}?', 'Remembering a detail', 'Sending a photo', 'Planning a surprise', 'Helping with a task', 'Checking in early', 'Making time for a call'],
  ['Which skill would {name} learn for fun?', 'Photography', 'Baking', 'Dancing', 'Making pottery', 'Playing piano', 'Speaking another language'],
  ['How would {name} spend an unexpected free hour?', 'Take a nap', 'Call someone', 'Finish a small task', 'Go outside', 'Listen to music', 'Try a hobby'],
  ['What would {name} choose for a phone-free evening?', 'Read', 'Cook', 'Draw', 'Play a board game', 'Walk', 'Talk over tea'],
  ['Which would {name} keep from a memorable day?', 'A ticket stub', 'A photo', 'A short journal entry', 'A tiny souvenir', 'A voice note', 'A playlist'],
  ['What does {name} most enjoy planning?', 'Trips', 'Meals', 'Gifts', 'Outfits', 'Celebrations', 'A relaxed weekend'],
];
export const gameIds = ['sketch', 'know', 'memory', 'same'];
export const difficulties = ['classic', 'hard'];

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createDuoGame(mode, difficulty = 'classic') {
  const base = { scores: [0, 0], finished: false, revision: 0 };
  const hard = difficulty === 'hard';
  if (mode === 'memory') {
    const faces = hard ? hardIcons : icons;
    return { ...base, deck: shuffled([...faces, ...faces]), turn: 0, matched: [], flipped: [], hideAt: 0,
      revealMs: hard ? 800 : 1100 };
  }
  const questions = mode === 'same' ? (hard ? hardSame : same) : (hard ? hardKnow : know);
  return { ...base, questions: shuffled(questions), round: 0,
    answers: [null, null], ready: [false, false] };
}

export function duoView(room, player, now = Date.now()) {
  const game = room.duo;
  const seat = room.players.indexOf(player);
  const players = room.players.map(({ name }) => name);
  const base = { seat, players, scores: game.scores, revision: game.revision };
  if (room.players.length < 2) return base;
  if (room.game === 'memory') {
    const showing = game.hideAt && now >= game.hideAt ? [] : game.flipped;
    return {
      ...base, turn: game.turn, matched: game.matched,
      cards: game.deck.map((icon, index) => game.matched.includes(index) || showing.includes(index) ? icon : null),
      canFlip: !game.finished && game.turn === seat && (!game.hideAt || now >= game.hideAt),
      totalPairs: game.deck.length / 2,
    };
  }
  const [question, ...options] = game.questions[game.round];
  const subject = game.round % 2;
  const revealed = game.answers.every(answer => answer !== null);
  return {
    ...base, round: game.round + 1, totalRounds: game.questions.length,
    question: question.replace('{name}', players[subject]), options, subject,
    submitted: game.answers[seat] !== null, ready: game.ready[seat],
    reveal: revealed ? game.answers : null,
  };
}

export function playDuo(room, player, body, now = Date.now()) {
  const game = room.duo;
  const seat = room.players.indexOf(player);
  if (room.players.length < 2 || game.finished) return 'This room is not accepting moves.';
  if (body.revision !== game.revision) {
    // Each player may answer or continue while the other player's update is in transit.
    if (room.game === 'memory' || body.round !== game.round + 1) return 'The game has moved on.';
  }
  const error = room.game === 'memory' ? flipCard(game, seat, body, now) : answerQuestion(room, seat, body);
  if (!error) game.revision++;
  return error;
}

function flipCard(game, seat, body, now) {
  const index = body.index;
  if (body.action !== 'flip' || !Number.isInteger(index) || index < 0 || index >= game.deck.length) {
    return 'Choose a card on the board.';
  }
  if (game.turn !== seat || now < game.hideAt) return 'Wait for your turn.';
  if (game.hideAt) {
    game.flipped = [];
    game.hideAt = 0;
  }
  if (game.matched.includes(index) || game.flipped.includes(index)) return 'Choose a face-down card.';
  game.flipped.push(index);
  if (game.flipped.length === 2) {
    const [first, second] = game.flipped;
    if (game.deck[first] === game.deck[second]) {
      game.matched.push(first, second);
      game.flipped = [];
      game.scores[seat]++;
      game.finished = game.matched.length === game.deck.length;
    } else {
      game.hideAt = now + game.revealMs;
      game.turn = 1 - seat;
    }
  }
  return null;
}

function answerQuestion(room, seat, body) {
  const game = room.duo;
  if (body.round !== game.round + 1) return 'The round has moved on.';
  const revealed = game.answers.every(answer => answer !== null);
  if (body.action === 'answer') {
    if (game.answers[seat] !== null) return 'You already answered this round.';
    if (!Number.isInteger(body.index) || body.index < 0 || body.index >= game.questions[game.round].length - 1) {
      return 'Choose one of the answers.';
    }
    game.answers[seat] = body.index;
    if (game.answers[0] !== null && game.answers[0] === game.answers[1]) {
      if (room.game === 'same') game.scores[0]++;
      else game.scores[1 - (game.round % 2)]++;
    }
  } else if (body.action === 'next' && revealed && !game.ready[seat]) {
    game.ready[seat] = true;
    if (game.ready.every(Boolean)) {
      if (game.round + 1 === game.questions.length) game.finished = true;
      else {
        game.round++;
        game.answers = [null, null];
        game.ready = [false, false];
      }
    }
  } else {
    return 'Wait until both answers are ready.';
  }
  return null;
}
