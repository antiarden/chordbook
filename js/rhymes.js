// Offline songwriter rhyming dictionary + optional Datamuse online lookup with seamless fallback.

const RHYME_FAMILIES = [
  ['men', 'ten', 'then', 'when', 'pen', 'den', 'again', 'amen', 'bend', 'end', 'friend', 'lend', 'mend', 'send', 'spend', 'tend', 'pretend', 'depend', 'defend', 'descend', 'extend'],
  ['feel', 'real', 'deal', 'heal', 'kneel', 'meal', 'peel', 'seal', 'steal', 'steel', 'wheel', 'ideal', 'reveal', 'appeal', 'conceal'],
  ['touch', 'much', 'such', 'clutch', 'crutch', 'dutch'],
  ['up', 'cup', 'pup', 'sup', 'rupt', 'interrupt'],
  ['fun', 'run', 'sun', 'one', 'won', 'done', 'none', 'gun', 'spun', 'stun', 'begun', 'undone', 'anyone', 'someone'],
  ['smart', 'art', 'part', 'start', 'heart', 'chart', 'cart', 'dart', 'apart', 'depart', 'restart', 'sweetheart'],
  ['love', 'dove', 'glove', 'shove', 'above', 'of'],
  ['me', 'be', 'see', 'free', 'tree', 'three', 'knee', 'key', 'sea', 'tea', 'she', 'he', 'we', 'flee', 'glee', 'agree', 'degree', 'memory', 'history', 'quality', 'gravity', 'clarity', 'angry', 'happy', 'heavy', 'ready', 'steady', 'empty', 'guilty', 'dirty', 'pretty', 'city', 'pity', 'mercy', 'story', 'glory', 'sorry', 'worry', 'only', 'lonely', 'slowly', 'holy', 'maybe', 'baby', 'lady', 'crazy', 'lazy', 'hazy', 'easy', 'dizzy', 'busy', 'company', 'melody', 'harmony', 'symphony'],
  ['made', 'fade', 'shade', 'blade', 'grade', 'jade', 'paid', 'said', 'raid', 'trade', 'wade', 'afraid', 'decade', 'parade', 'betrayed', 'stayed', 'played', 'prayed', 'delay', 'delayed', 'unmade'],
  ['same', 'name', 'game', 'fame', 'flame', 'blame', 'shame', 'claim', 'frame', 'tame', 'came', 'lame', 'aim', 'became', 'exclaim', 'reclaim'],
  ['night', 'light', 'bright', 'fight', 'might', 'right', 'sight', 'tight', 'flight', 'fright', 'height', 'white', 'write', 'bite', 'kite', 'quite', 'site', 'spite', 'tonight', 'alright', 'delight', 'invite', 'ignite', 'midnight', 'starlight', 'twilight', 'sunlight', 'insight', 'quiet'],
  ['own', 'known', 'shown', 'bone', 'cone', 'done', 'gone', 'loan', 'lone', 'moan', 'phone', 'stone', 'throne', 'tone', 'zone', 'alone', 'atone', 'grown', 'thrown', 'blown', 'flown', 'unknown', 'overgrown', 'microphone', 'cornerstone'],
  ['down', 'town', 'drown', 'crown', 'brown', 'frown', 'gown', 'clown', 'around', 'found', 'ground', 'bound', 'hound', 'pound', 'round', 'sound', 'wound', 'profound', 'surround', 'unbound'],
  ['day', 'way', 'say', 'may', 'pay', 'play', 'stay', 'pray', 'gray', 'grey', 'clay', 'lay', 'ray', 'bay', 'hay', 'away', 'delay', 'decay', 'display', 'today', 'yesterday', 'someday', 'anyway', 'always', 'betray', 'repay', 'runaway', 'highway', 'hallway', 'fade away'],
  ['mind', 'find', 'kind', 'blind', 'bind', 'grind', 'wind', 'behind', 'remind', 'unwind', 'define', 'design', 'decline', 'divine', 'line', 'mine', 'nine', 'pine', 'shine', 'sign', 'spine', 'vine', 'whine', 'wine', 'fine', 'dine', 'align', 'combine', 'confine', 'outline', 'sunshine', 'skyline'],
  ['time', 'rhyme', 'climb', 'crime', 'dime', 'lime', 'mime', 'prime', 'chime', 'grime', 'sublime', 'sometime', 'lifetime', 'nighttime', 'daytime', 'anytime'],
  ['go', 'so', 'no', 'know', 'low', 'slow', 'show', 'grow', 'glow', 'blow', 'flow', 'snow', 'throw', 'crow', 'row', 'owe', 'woe', 'toe', 'though', 'below', 'shadow', 'window', 'hollow', 'follow', 'borrow', 'sorrow', 'tomorrow', 'meadow', 'echo', 'halo', 'hero', 'zero', 'let go', 'overflow'],
  ['cold', 'hold', 'old', 'bold', 'fold', 'gold', 'mold', 'sold', 'told', 'scold', 'behold', 'unfold', 'retold', 'untold', 'controlled'],
  ['fall', 'call', 'all', 'ball', 'hall', 'mall', 'small', 'tall', 'wall', 'crawl', 'drawl', 'sprawl', 'stall', 'recall', 'waterfall', 'overall'],
  ['rain', 'pain', 'main', 'plain', 'stain', 'strain', 'train', 'vain', 'vein', 'chain', 'drain', 'gain', 'grain', 'lane', 'mane', 'pane', 'sane', 'cane', 'again', 'remain', 'contain', 'explain', 'complain', 'refrain', 'insane', 'hurricane', 'windowpane'],
  ['tear', 'fear', 'near', 'dear', 'clear', 'year', 'hear', 'here', 'gear', 'rear', 'shear', 'smear', 'spear', 'cheer', 'beer', 'deer', 'peer', 'steer', 'appear', 'disappear', 'sincere', 'atmosphere', 'severe'],
  ['fire', 'wire', 'tire', 'hire', 'dire', 'mire', 'liar', 'choir', 'higher', 'desire', 'inspire', 'admire', 'retire', 'entire', 'expire', 'wildfire', 'bonfire'],
  ['eyes', 'lies', 'skies', 'rise', 'size', 'wise', 'cries', 'dies', 'flies', 'sighs', 'ties', 'tries', 'prize', 'realize', 'apologize', 'paradise', 'compromise', 'disguise', 'sunrise', 'surprise', 'lullabies', 'goodbyes'],
  ['break', 'take', 'make', 'wake', 'shake', 'ache', 'bake', 'cake', 'fake', 'lake', 'quake', 'rake', 'sake', 'snake', 'stake', 'awake', 'mistake', 'heartbreak', 'forsake', 'remake', 'undertake'],
  ['back', 'black', 'crack', 'pack', 'rack', 'sack', 'stack', 'track', 'lack', 'hack', 'attack', 'feedback', 'flashback', 'throwback', 'railroad track'],
  ['home', 'roam', 'foam', 'dome', 'comb', 'poem', 'stone', 'bone', 'alone', 'phone', 'tone', 'zone', 'unknown'],
  ['burn', 'turn', 'learn', 'earn', 'fern', 'yearn', 'stern', 'return', 'concern', 'overturn', 'sunburn'],
  ['still', 'will', 'fill', 'hill', 'kill', 'mill', 'pill', 'spill', 'thrill', 'chill', 'drill', 'grill', 'skill', 'until', 'fulfill', 'standstill', 'downhill'],
  ['blue', 'true', 'new', 'knew', 'flew', 'blew', 'grew', 'threw', 'drew', 'brew', 'crew', 'few', 'view', 'through', 'you', 'too', 'two', 'who', 'do', 'due', 'hue', 'cue', 'glue', 'clue', 'shoo', 'shoe', 'undo', 'breakthrough', 'déjà vu', 'review', 'renew', 'pursue', 'rescue'],
  ['face', 'place', 'space', 'grace', 'trace', 'race', 'chase', 'case', 'base', 'pace', 'lace', 'vase', 'embrace', 'erase', 'replace', 'disgrace', 'retrace', 'fireplace'],
  ['hard', 'card', 'guard', 'yard', 'scarred', 'barred', 'star', 'far', 'car', 'scar', 'bar', 'jar', 'tar', 'are', 'guitar', 'bizarre', 'afar', 'discard', 'regard', 'backyard'],
  ['dark', 'mark', 'park', 'spark', 'bark', 'lark', 'shark', 'stark', 'arc', 'embark', 'remark', 'landmark', 'after dark'],
  ['lost', 'cost', 'frost', 'crossed', 'tossed', 'exhaust', 'ghost', 'most', 'post', 'host', 'coast', 'toast', 'almost'],
  ['gone', 'dawn', 'drawn', 'lawn', 'pawn', 'yawn', 'on', 'song', 'long', 'wrong', 'strong', 'belong', 'along', 'prolong', 'headstrong'],
  ['hand', 'land', 'sand', 'band', 'stand', 'brand', 'grand', 'plan', 'man', 'can', 'ran', 'tan', 'van', 'fan', 'span', 'demand', 'expand', 'command', 'understand', 'wonderland'],
  ['breath', 'death', 'left', 'drift', 'shift', 'lift', 'gift', 'rift', 'swift', 'sift', 'uplift'],
  ['sleep', 'deep', 'keep', 'weep', 'sweep', 'creep', 'cheap', 'leap', 'reap', 'steep', 'sheep', 'asleep', 'overkeep'],
  ['door', 'floor', 'more', 'pour', 'roar', 'shore', 'sore', 'store', 'tore', 'wore', 'war', 'core', 'four', 'before', 'explore', 'ignore', 'restore', 'evermore', 'anymore'],
  ['dream', 'scream', 'seem', 'team', 'beam', 'cream', 'gleam', 'stream', 'steam', 'theme', 'scheme', 'redeem', 'extreme', 'supreme', 'daydream'],
  ['fade', 'stay', 'away', 'okay', 'gray', 'play', 'today', 'yesterday'],
  ['head', 'dead', 'red', 'bed', 'fed', 'led', 'read', 'said', 'bread', 'dread', 'lead', 'shed', 'spread', 'thread', 'tread', 'ahead', 'instead', 'misread', 'unsaid'],
  ['good', 'would', 'could', 'should', 'wood', 'hood', 'stood', 'blood', 'flood', 'mud', 'bud', 'understood', 'childhood', 'neighborhood'],
  ['fast', 'last', 'past', 'cast', 'vast', 'blast', 'glass', 'pass', 'grass', 'class', 'mass', 'brass', 'outcast', 'forecast', 'steadfast'],
  ['never', 'ever', 'forever', 'clever', 'sever', 'lever', 'whatever', 'whenever', 'wherever', 'however', 'together', 'weather', 'feather', 'leather', 'better', 'letter'],
  ['over', 'clover', 'cover', 'lover', 'hover', 'sober', 'october', 'closer', 'shoulder', 'colder', 'older', 'boulder', 'soldier', 'discover', 'recover', 'undercover'],
  ['blood', 'flood', 'mud', 'dud', 'bud', 'stud', 'love', 'glove', 'above', 'dove'],
  ['room', 'boom', 'bloom', 'doom', 'gloom', 'groom', 'loom', 'zoom', 'tomb', 'womb', 'soon', 'moon', 'noon', 'tune', 'june', 'rune', 'spoon', 'balloon', 'afternoon', 'immune', 'out of tune'],
  ['air', 'care', 'dare', 'fair', 'hair', 'pair', 'rare', 'scare', 'share', 'spare', 'stare', 'swear', 'tear', 'wear', 'where', 'there', 'bear', 'chair', 'prayer', 'despair', 'repair', 'compare', 'aware', 'nowhere', 'somewhere', 'anywhere'],
  ['word', 'bird', 'heard', 'third', 'blur', 'her', 'sir', 'stir', 'fur', 'occur', 'prefer', 'remember', 'november', 'december', 'september', 'surrender', 'tender', 'render', 'bender'],
  ['alive', 'drive', 'five', 'dive', 'hive', 'live', 'strive', 'thrive', 'arrive', 'survive', 'revive', 'contrive', 'deprive'],
  ['smile', 'mile', 'while', 'file', 'pile', 'style', 'tile', 'wild', 'child', 'mild', 'aisle', 'dial', 'trial', 'denial', 'exile', 'profile', 'meanwhile', 'awhile'],
  ['ghost', 'most', 'coast', 'post', 'host', 'roast', 'toast', 'boast', 'close', 'chose', 'rose', 'pose', 'nose', 'those', 'goes', 'flows', 'knows', 'shows', 'glows', 'grows', 'shadows', 'windows'],
];

// Build fast lookup map: word -> Set of rhyming words
const WORD_TO_FAMILIES = new Map();
RHYME_FAMILIES.forEach((fam, idx) => {
  for (const w of fam) {
    const key = w.toLowerCase();
    if (!WORD_TO_FAMILIES.has(key)) WORD_TO_FAMILIES.set(key, []);
    WORD_TO_FAMILIES.get(key).push(idx);
  }
});

// Deduplicated pool for heuristic suffix fallback
const ALL_WORDS = Array.from(WORD_TO_FAMILIES.keys());

function estimateSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 1;
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

export function findOfflineRhymes(query) {
  const clean = (query || '').trim().toLowerCase().replace(/[^a-z\s'-]/g, '');
  if (!clean) return { perfect: [], near: [] };

  const famIndices = WORD_TO_FAMILIES.get(clean) || [];
  const perfectSet = new Set();
  const nearSet = new Set();

  for (const fi of famIndices) {
    for (const w of RHYME_FAMILIES[fi]) {
      if (w !== clean) perfectSet.add(w);
    }
  }

  // Ending-based heuristic for words not in our built-in list (or to add slant rhymes)
  if (clean.length >= 2) {
    const suf3 = clean.slice(-3);
    const suf2 = clean.slice(-2);
    const vowelEnd = clean.match(/[aeiouy]+[^aeiouy]*$/);
    const vTail = vowelEnd ? vowelEnd[0] : suf2;

    for (const w of ALL_WORDS) {
      if (w === clean || perfectSet.has(w)) continue;
      if (suf3.length === 3 && w.endsWith(suf3)) {
        if (perfectSet.size < 20) perfectSet.add(w);
        else nearSet.add(w);
      } else if (vTail.length >= 2 && w.endsWith(vTail)) {
        nearSet.add(w);
      } else if (w.endsWith(suf2) && nearSet.size < 24) {
        nearSet.add(w);
      }
    }
  }

  const sortBySyl = (arr) =>
    arr
      .map(word => ({ word, syllables: estimateSyllables(word) }))
      .sort((a, b) => a.syllables - b.syllables || a.word.localeCompare(b.word));

  return {
    perfect: sortBySyl(Array.from(perfectSet)).slice(0, 48),
    near: sortBySyl(Array.from(nearSet)).slice(0, 32),
  };
}

export async function lookupRhymes(query, { allowOnline = true } = {}) {
  const clean = (query || '').trim().toLowerCase();
  if (!clean) return { perfect: [], near: [], source: 'offline' };

  const offline = findOfflineRhymes(clean);
  if (!allowOnline || !navigator.onLine) {
    return { ...offline, source: 'offline' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const [rhyRes, nearRes] = await Promise.all([
      fetch(`https://api.datamuse.com/words?rel_rhy=${encodeURIComponent(clean)}&max=40`, { signal: controller.signal }),
      fetch(`https://api.datamuse.com/words?rel_nry=${encodeURIComponent(clean)}&max=24`, { signal: controller.signal }),
    ]);
    clearTimeout(timer);

    if (!rhyRes.ok) throw new Error('Datamuse failed');
    const rhyData = await rhyRes.json();
    const nearData = nearRes.ok ? await nearRes.json() : [];

    const mapItem = (it) => ({
      word: it.word,
      syllables: it.numSyllables || estimateSyllables(it.word),
    });

    const perfect = rhyData.map(mapItem);
    const near = nearData.map(mapItem);
    if (perfect.length === 0 && near.length === 0) {
      return { ...offline, source: 'offline' };
    }
    return { perfect, near, source: 'online' };
  } catch {
    return { ...offline, source: 'offline' };
  }
}
