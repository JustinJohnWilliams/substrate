# SUBSTRATE: build contract

A procedural continent where language is the living thing. One tribe, one invented language, 6000 years.
People migrate, separate, and their speech drifts by regular sound laws. Newcomers inherit place names they
don't understand. The viewer scrubs through time, clicks a river, and sees its name as a geological drill core
of dead languages, and hears each layer spoken. Nothing on screen may be faked: every etymology must be the
true record of what the simulation did.

## Rules for all modules
- Classic scripts, IIFE, attach to `globalThis.SUB`. No deps, no imports, no DOM (must run in Node and a Worker;
  only voice playback may touch AudioContext, lazily). In Node: `require('./core.js')` first, then your file.
- All randomness via `SUB.rng(seed)` (see src/core.js; use `.fork(label)`). Deterministic. No Math.random / Date.
- Simulation output must survive structuredClone (plain data, typed arrays; no functions, no class instances).
- Own ONLY your own files. Do not edit core.js, the contract or others' files; report problems in your final message.
- Raspberry Pi 5 with 4 cores, shared by four agents: keep tests light. No npm installs, no browsers, no network.
- `Form` = array of phoneme strings drawn only from SUB.CONSONANTS and SUB.VOWELS (e.g. ['tʃ','a','r','uː']).
- Write a quick test in test/<module>.test.js runnable by plain `node`. Look at real output with your own judgement
  and iterate on quality; passing assertions is not the bar, being delightful and believable is.

## terrain.js  (agent: Terrain)
`SUB.terrain.generate(seed) -> world` (< 2 s in Node here)
```
{ seed, w:480, h:300,
  elev:Float32Array,      // sea level = 0, roughly -1..1
  water:Uint8Array,       // 0 land, 1 ocean, 2 lake
  temp, moist:Float32Array 0..1, biome:Uint8Array, biomeNames:[string],
  hab:Float32Array 0..1,  // habitability
  features:[{ id, kind, x, y,            // label anchor, grid coords (id === index)
     size:0..1, traits:[string],         // see trait list
     path:[[x,y],..]|null,               // rivers: smooth, source -> mouth; mountains: ridge line
     width:[number]|null, parent:id|null,// river: per-point width; tributary's parent river
     cells:Int32Array|null }],           // area features: member cells (y*w+x)
  sites:[{ id, x, y, hab, coastal:bool, river:featureId|null, features:[featureId], traits:[string],
     nbr:[[siteId,cost],..] }] }         // 350-450 sites, poisson-spaced, travel graph, cost ~1 easy .. 10 hard
```
kinds: river, mountain (range), peak, lake, bay, island, cape, forest, marsh, desert, plain. ~25-40 rivers incl. tributaries,
~70-110 features total. nbr costs: river valleys and coasts cheap, mountains/desert dear, short sea crossings possible but
dear, graph fully connected. traits (whatever is true of the place): big small long cold warm high white black red green
wet dry deep fast old north south east west stony salt windy.
One main continent plus islands, filling the frame well but with ocean margin; real drainage (rivers obey elevation,
tributaries join, no crossings); mountain ranges that create language barriers and rain shadows.
`SUB.terrain.paint(world, {theme:'light'|'dark', scale:int}) -> {width,height,data:Uint8ClampedArray RGBA}`: beautiful, QUIET
shaded relief (hillshade with fine detail at scale 3, bathymetric contour bands in the sea, subtle biome tint). Like the grey
relief base beneath a geological survey map: colour overlays and labels will sit on top, so low contrast and low saturation.
light: land around #e3e7e1 cool paper, sea around #b9cbd0. dark: land around #242b2f, sea around #12191e. scale 3 in < 1.5 s.
Rivers are NOT painted (UI draws them as vectors).

## lang.js  (agent: Language)
A language is plain data:
```
{ id:int, parentId:int|null, born:year, name:string, year:int(last evolved),
  order:'modHead'|'headMod', stress:'initial'|'penult'|'final',
  lex:{ concept: { form:Form, root:string,             // root = stable cognate id, kept through inheritance AND borrowing
                   origin:'inherited'|'loan'|'coined'|'shifted', from:langId|null, since:year, note:string|null } },
  affixes:{...}, changes:[Change] }
Change = { year, id, name, notation, description, examples:[{concept,before:Form,after:Form}], ...rule data (plain) }
```
~90 concepts in `SUB.lang.CONCEPTS`: all feature kinds, every trait above, village/fort/ford/market/field, body, kin, animals,
trees, elements, numbers 1-5, verbs-as-nouns (cross, meet, sing, burn).
```
createProto(rng,{id,year}) -> lang            distinctive phonotactics each time (syllable shapes, inventory, harmony...)
daughter(rng,lang,{id,year}) -> lang          deep copy with parentId; new autonym
evolve(rng,lang,year) -> Change|null          ONE plausible regular sound change over the whole lexicon, mutates lang.
applyChange(lang,change,form) -> Form         the same law applied to any other word (place names go through this)
drift(rng,lang,year) -> [{concept,text}]      small lexical/semantic replacement (e.g. 'valley' takes the word for 'mouth')
borrow(rng,to,from,concept,year) -> bool      loan, nativized
nativize(lang,form) -> Form                   hearing a foreign word through this language's phonology
nameFor(rng,lang,{kind,traits}) -> {form,gloss,parts:[{concept,form}]}   descriptive toponym; big features often get the bare noun
compound(lang,parts) -> Form                  joins per word order with juncture phonology
wear(rng,lang,form) -> Form                   erosion of opaque long names (cf. Eboracum > York)
spell(form,lang?) -> string                   pretty readable romanization, capital first letter optional via caller, max info, few diacritics
ipa(form) -> string      stressIndex(lang,form) -> int (syllable)      distance(a,b) -> 0..1 (shared-meaning lexical+phonetic)
```
Sound changes must be REAL typology with conditioning environments (Grimm-like chain shifts, lenition, palatalization, umlaut,
final devoicing, vowel loss, compensatory lengthening, monophthongization, nasalization, rhotacism, debuccalization, great vowel
shift, epenthesis...), 35+ rule types, chosen only if applicable, weighted so words neither vanish nor balloon: after 6000 years
(~1 change/120-180 years) words must stay 2-9 phonemes, pronounceable, mostly distinct, and sister languages visibly cognate.
Aesthetics matter: names should make a reader want to say them, and different proto seeds should feel different.

## voice.js  (agent: Voice)
`SUB.voice.render(form,{pitch=120,rate=1,seed=0,stress=0,gender=0..1,sampleRate=24000}) -> {samples:Float32Array,sampleRate}` pure JS
formant synthesizer (Klatt-style: glottal source with jitter, cascade/parallel resonators, coarticulated formant transitions,
locus-based plosives with VOT and bursts, shaped fricative noise, nasals with zeros, trills/taps, intonation). Every phoneme in
the inventory must be distinct and recognizable. Aim for warm and human, a voice from another room, with NO clicks or clipping.
< 60 ms per word. `SUB.voice.speak(form,opts) -> Promise` (plays through shared AudioContext with light synthesized room reverb;
resolves when done), `SUB.voice.sequence([{form,opts}],{gap=0.25,onStart(i)}) -> Promise`, `SUB.voice.stop()`.
The speaker for a language: opts from `SUB.voice.speakerFor(langId)`.

## history.js  (agent: History): consumes terrain + lang by the API above
`SUB.history.simulate(world, seed, {years:6000, step:25, onProgress?}) -> history` (< 3 s in Node here)
```
{ years, step, steps, start:{site,langId},
  languages:[ { id, parentId, name, spelling, born, died|null, hue:0..360, depth, peak:int sites, order, stress,
       changes:[Change], words:{concept:[[year,Form,origin,from],...]},  // only entries where it changed; ~20 core concepts
       } ],                                        // 12-30 languages in total
  occ:[Int16Array(sites)],  // per step: langId or -1      pop:[Uint8Array(sites)]  // 0 empty .. 255 city
  names:[ { target:{type:'feature'|'site',id}, layers:[Layer] } ],
  events:[ { year, kind, text, x, y, langs:[id], target? } ],     // 60-150, readable chronicle, plain vivid English
  wonders:[ { year, kind, title, text, target, score } ] }        // the best discoveries, sorted by score desc
Layer = { year, langId, event, form:Form, spelling, ipa, gloss|null, parts:[{concept,form,langId}]|null, note }
```
Layer.event: 'coined' (transparent), 'shifted' (sound law changed it: note names the law), 'opaque' (speakers no longer recognize the
parts), 'adopted' (newcomers took it over, nativized), 'extended' (newcomers added their own generic, cf. River Avon), 'worn',
'reinterpreted' (folk etymology: opaque name resembles real words, cf. crayfish), 'renamed' (old name lost), 'forgotten' (nobody left).
Mechanics, not scripts: tribes start at one site, population grows, bud off to neighbours by nbr cost; separation accumulates by
contact distance until a dialect becomes a language; languages spread, conquer, retreat, die; climate shocks and plagues empty regions;
elites leave loanwords; newcomers ask locals for a name and take the answer as opaque. Tautologies ("River River") must EMERGE from
that and be DETECTED by comparing true part meanings, never planted. Other wonders to detect: longest-surviving name, cognates that no
longer resemble each other at all, false friends/chance lookalikes, a name that outlived 3+ languages, folk etymologies, a language that
survives only in one river's name, words borrowed there and back. Continuity rule: every layer's form must follow from the previous one.
`SUB.history.layerAt(nameRecord, year) -> Layer|null` ; `SUB.history.wordAt(history,langId,concept,year) -> Form|null`

## ui (lead, not an agent): src/ui.js, src/page.html, build.js
