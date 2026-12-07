// Words the smart censor bar looks at even though they are NOT in the person's blocked-words list.
// They are only candidates: each one is judged in its sentence by the same model and strictness slider as a blocked word,
// and gets a bar only when the sentence uses it in the unwanted sense ("I will kill you" yes, "kill the process" no).
// Candidates = this built-in list + the forms of the person's own words (plurals, -ing, -ed, -er, -y ...).
// Words the person blocked themselves are left out here: they are always handled as blocked words.
const WB_EXTRA = (() => {
  const BASE = [
    // profanity and vulgar slang
    "fuck", "fucker", "motherfucker", "shit", "bullshit", "horseshit", "crap", "damn", "dammit", "goddamn", "bitch", "bastard", "asshole", "ass", "arse", "arsehole",
    "dick", "dickhead", "cock", "prick", "pussy", "cunt", "twat", "bollocks", "wanker", "douche", "douchebag", "jackass", "dumbass", "piss", "slut", "whore", "skank",
    "tit", "tits", "boob", "boobs", "cum", "jizz", "turd", "bugger", "shag", 
    // sexual
    "porn", "porno", "nude", "nudes", "naked", "sex", "sexy", "horny", "anal", "blowjob", "handjob", "orgasm", "masturbate", "erotic", "fetish", "hentai", "milf",
    "dildo", "penis", "vagina", "boner", "sperm", "rape", "rapist", "molest", "pedophile", "pedo", "incest", "stripper", "hooker", "nsfw",
    // insults
    "idiot", "moron", "imbecile", "stupid", "dumb", "loser", "retard", "scumbag", "pervert", "psycho", "jerk", "creep", "dork", "fatso",
    // slurs
    "nigger", "nigga", "faggot", "fag", "dyke", "tranny", "chink", "gook", "spic", "wetback", "kike", "coon", "paki", "towelhead", "raghead",
    // violence and threats
    "kill", "murder", "shoot", "stab", "strangle", "behead", "slaughter", "massacre", "torture", "bomb", "terrorist", "suicide", "choke", 
    // drugs and gambling
    "cocaine", "heroin", "meth", "methamphetamine", "fentanyl", "ecstasy", "lsd", "weed", "marijuana", "overdose",
    "casino", "gamble", "gambling", "poker", "jackpot", "roulette", "blackjack", "sportsbook",
  ];
  const SUFFIXES = ["s", "es", "ed", "ing", "er", "ers", "y", "ly"];
  const SIMPLE = /^[\p{L}]+$/u, V = /[aeiou]/, CVC = /[^aeiou][aeiou][^aeiouwxy]$/;

  function forms(w) {
    const out = [w];
    for (const s of SUFFIXES) {
      if (w.endsWith(s) && s !== "s" && s !== "y") continue;
      let f;
      if (s === "s") f = w.endsWith("s") ? null : w + "s";
      else if (s === "es") f = /(s|x|z|ch|sh)$/.test(w) ? w + "es" : null;
      else if (s === "ly") f = w.endsWith("l") ? w + "y" : w + "ly";
      else if (w.endsWith("e") && (s === "ed" || s === "er" || s === "ers")) f = w + s.slice(1);                  // love -> loved, lover
      else if (w.endsWith("e") && s === "ing") f = w.slice(0, -1) + "ing";                                         // love -> loving
      else if (w.length <= 6 && CVC.test(w) && V.test(w)) f = w + w[w.length - 1] + s;                             // shit -> shitting, shitty
      else f = w + s;
      if (f) out.push(f);
    }
    return out;
  }

  // a matcher (see matcher.js) for the candidates, or null when there is nothing to look for.
  // EVERY simple word in the blocked list gets its forms looked at (any number of words: forms are plain Set entries, built once
  // per list and looked up token by token, so 7,000+ words cost a few milliseconds to build and nothing extra per page word).
  let lastFor = null, lastM = null;
  function build(blocked) {
    if (blocked === lastFor) return lastM;
    const mine = new Set();
    for (const raw of blocked || []) mine.add(String(raw).trim().toLowerCase());
    const set = new Set();
    for (const w of BASE) for (const f of forms(w)) set.add(f);
    for (const w of mine) { // "fuck" blocked -> "fucking", "fucker" ... are looked at too
      if (w.length < 3 || w.length > 30 || !SIMPLE.test(w)) continue;
      for (const f of forms(w)) set.add(f);
    }
    for (const w of mine) set.delete(w); // blocked words themselves are handled as blocked words
    const m = WB_MATCH.build([...set], false);
    lastFor = blocked; lastM = m.empty ? null : m;
    return lastM;
  }
  return { BASE, forms, build };
})();
if (typeof module !== "undefined") module.exports = WB_EXTRA;
