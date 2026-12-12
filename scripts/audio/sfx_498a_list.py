# -*- coding: utf-8 -*-
"""Patch 4.9.8a (+ 4.9.8a-Fix) – Liste der ElevenLabs-Klänge (eine Quelle für Erzeugung, Nachbearbeitung, Manifest und Hörprobe-Board).

Jeder Eintrag: Kennung im Spiel (Vertrag mit `src/data/islandAudio.ts`, `src/audio/audio.ts`), Gruppe, Dauer der Anfrage (s), Kanäle,
kbit/s, Schleife, Bus, Pegel im Spiel (dB), Reichweite (`foot` 90 m / `naval` 650 m), Ziel-Lautheit (LUFS) und je Variante ein Prompt.
Prompt-Regel: reine, trockene, filmreife Effekte, nie Musik, nie Sprache.

4.9.8a-Fix: Pegel-Staffelung über die Ziel-Lautheit je Gruppe (Pegel im Spiel überall 0 dB): Flächen ≈ −24 … −22 LUFS, Oberfläche ≈ −20,
Schritte und Welt ≈ −18 … −16, Nahkampf ≈ −13, Kanonen, Blitz und Donner ≈ −9 … −8 (Einmal-Klänge nach der höchsten Momentan-Lautheit, Schleifen
integriert). Neu oder neu erzeugt (`FIX_IDS`, Roh-Clips in `qa_tmp/498a_fix_raw/`): Wind-Grundbett und Böen statt des pfeifenden Sturmwinds,
Bugwelle, Segelwind, offene See, brachiale Kanonen, Einschlag an Land, ruhige Nacht, Lichtkunst und Ultimate-Einblendung ohne Glocke.
"""

NO = ', no music, no voices, no speech'

# (Kennung, Gruppe, Dauer, Kanäle, kbit/s, Schleife, Bus, Pegel dB, Reichweite, Ziel-LUFS, Beschreibung, [Prompts je Variante])
SOUNDS = [
    # --- Gewitter & Wetter -------------------------------------------------------------------------------------------------------
    ('w.strike', 'wetter', 2.0, 2, 112, False, 'sfx', 0, 'naval', -8.5, 'Blitzeinschlag nah mit Druckwelle', [
        'Close violent lightning strike, sharp electric crackling whip followed by a heavy booming pressure wave, outdoor storm, cinematic dry sound effect' + NO,
        'Lightning bolt hitting very close, searing high voltage snap and an explosive thunder blast with a short rumble tail, cinematic sound effect' + NO,
    ]),
    ('w.thunder', 'wetter', 5.0, 2, 112, False, 'sfx', 0, 'naval', -9.5, 'Donnergrollen fern', [
        'Distant deep rolling thunder over the open sea, long low growl slowly fading out, cinematic storm sound effect' + NO,
        'Very far away low thunder rumble with slow heavy decay, ominous, cinematic sound effect' + NO,
        'Medium distance thunder crack followed by a long rolling rumble across the sky, cinematic sound effect' + NO,
    ]),
    ('w.rain_soft', 'wetter', 6.0, 2, 96, True, 'ambience', 0, 'foot', -24.0, 'Regen weich (Schleife)', [
        'Soft steady rain falling on wooden roofs and cobblestones, gentle continuous ambience, no thunder' + NO,
    ]),
    ('w.rain_heavy', 'wetter', 6.0, 2, 96, True, 'ambience', 0, 'foot', -22.0, 'Regen dicht (Schleife)', [
        'Heavy dense rain downpour splashing on stone and wood, continuous storm rain ambience, no thunder' + NO,
    ]),
    # 4.9.8a-Fix: das pfeifende `w.wind_storm` ist abgelöst – tiefes, breites Grundbett plus seltene, weiche Böen (Pausen 12 – 30 s im Spiel)
    ('w.wind_deep', 'wetter', 8.0, 2, 96, True, 'ambience', 0, 'foot', -23.0, 'Wind-Grundbett tief und breit, ohne Pfeifen (Schleife)', [
        'Deep low broad wind bed over open sea, soft steady rumbling movement of air, warm low frequencies, no whistling, no howling,'
        ' no high tones, no rain, continuous seamless ambience' + NO,
    ]),
    ('w.gust', 'wetter', 3.0, 2, 96, False, 'ambience', 0, 'foot', -24.0, 'weiche Böe (selten, tief, ohne Pfeifen)', [
        'A single soft low wind gust swelling up and fading away, deep breathy whoosh of moving air, smooth, no whistle, no howl, no rain' + NO,
        'Gentle deep gust of sea wind rising and falling, low rumble of air, airy and soft, no whistling, no howling, no rain' + NO,
    ]),
    # --- Seegefecht & Schiff -----------------------------------------------------------------------------------------------------
    ('s.cannon', 'see', 2.5, 2, 128, False, 'sfx', 0, 'naval', -8.5, 'Kanonenschuss brachial und tief (4.9.8a-Fix)', [
        'Massive 18th century naval cannon firing at close range, brutal deep black powder detonation, huge low-end boom with'
        ' chest-thumping punch, short rolling echo over open water' + NO,
        'Heavy iron warship cannon blast, enormous explosive thunderous boom, very deep sub bass impact, crackling powder,'
        ' rolling echo across the sea' + NO,
        'Big ship cannon fired from a wooden gun deck, violent sharp blast and deep booming thump, low rumbling tail over water' + NO,
    ]),
    ('s.woodhit', 'see', 1.2, 1, 80, False, 'sfx', 0, 'naval', -12.0, 'Kugel schlägt in Schiffsholz', [
        'Cannonball smashing into a wooden ship hull, loud crack with splintering wood shards flying' + NO,
        'Heavy impact on thick ship timber, wood breaking and splinters scattering' + NO,
    ]),
    ('s.splash', 'see', 1.2, 1, 80, False, 'sfx', 0, 'naval', -13.0, 'Kugel schlägt ins Wasser', [
        'Cannonball hitting the sea, heavy water impact with a tall splash fountain' + NO,
        'Large object plunging into the ocean, deep water impact and splashing spray falling back' + NO,
    ]),
    ('s.landhit', 'see', 1.5, 1, 96, False, 'sfx', 0, 'naval', -11.0, 'Kugel schlägt an Land ein (Fels, Erde, Mauer)', [
        'Heavy cannonball slamming into rocky ground, deep thud with cracking stone, dirt and gravel debris raining down, no water, no splash' + NO,
        'Iron cannonball impact on earth and a stone wall, deep crunching thump, rubble and dust scattering, no water, no splash' + NO,
    ]),
    # 4.9.8a-Fix: Hochsee-Klangbild an Bord (ersetzt die Strand-Brandung auf offenem Meer)
    ('s.bow', 'see', 7.0, 2, 112, True, 'ambience', 0, 'foot', -23.0, 'Bugwelle am Holzrumpf (Schleife, nach Fahrt)', [
        'Bow wave of a wooden sailing ship cutting through open sea, rushing water foaming and hissing along a wooden hull, steady,'
        ' seamless loop, no beach, no breaking shore waves, no seagulls' + NO,
    ]),
    ('s.sailwind', 'see', 6.0, 2, 96, True, 'ambience', 0, 'foot', -24.0, 'Wind atmet in den Segeln, Takelage (Schleife)', [
        'Wind breathing into large canvas sails on a tall ship, soft flapping and filling of sailcloth, gentle rigging ropes creaking,'
        ' steady loop, no whistling, no howling, no rain' + NO,
    ]),
    ('s.sea', 'see', 6.0, 2, 96, True, 'ambience', 0, 'foot', -23.0, 'offenes Meer fern der Küste (Schleife)', [
        'Open ocean ambience far from land, deep rolling swell and soft water lapping against a wooden ship hull, calm, seamless loop,'
        ' no beach surf, no shore waves, no seagulls' + NO,
    ]),
    ('s.creak', 'see', 6.0, 1, 80, True, 'ambience', 0, 'foot', -24.0, 'Rumpf und Takelage knarren (Schleife)', [
        'Wooden sailing ship hull and rigging creaking and groaning in rolling waves, ropes straining, continuous, no water splashes' + NO,
    ]),
    ('s.sail', 'see', 1.5, 1, 80, False, 'sfx', 0, 'foot', -16.0, 'Segel setzen, Wind fängt sich', [
        'Canvas sail unfurling and snapping full as it catches the wind, ropes running through wooden blocks' + NO,
    ]),
    ('s.anchor', 'see', 2.5, 1, 80, False, 'sfx', 0, 'naval', -16.0, 'Ankerkette und Platsch', [
        'Heavy iron anchor chain rattling out quickly through a wooden hawse, ending with a deep splash into the sea' + NO,
    ]),
    ('s.whistle', 'see', 1.0, 1, 80, False, 'sfx', 0, 'naval', -16.0, 'pfeifende Kanonenkugel', [
        'Cannonball whistling past overhead, fast descending whoosh' + NO,
    ]),
    ('s.sink', 'see', 3.0, 1, 80, False, 'sfx', 0, 'naval', -11.0, 'Schiff sinkt', [
        'Large wooden ship sinking, deep groaning timber, cracking beams and gurgling water rushing in' + NO,
    ]),
    ('s.foghorn', 'see', 3.0, 1, 80, False, 'sfx', 0, 'naval', -12.0, 'Nebelhorn (Weltboss)', [
        'Very deep ominous ship foghorn blast across the sea, one long low tone' + NO,
    ]),
    ('s.roar', 'see', 2.5, 1, 80, False, 'sfx', 0, 'naval', -10.0, 'Seeungeheuer brüllt', [
        'Enormous sea monster roaring from the deep, guttural, wet and rumbling creature sound, no human voice' + NO,
    ]),
    # --- Nahkampf ----------------------------------------------------------------------------------------------------------------
    ('k.swing_light', 'kampf', 0.5, 1, 80, False, 'sfx', 0, 'foot', -14.0, 'leichter Hieb (Varianten zur Aufnahme 4.9.6b)', [
        'Fast light sabre swing through the air, sharp thin whoosh, no impact' + NO,
        'Quick thin blade slicing the air, short crisp swish, no impact' + NO,
    ]),
    ('k.swing_heavy', 'kampf', 0.6, 1, 80, False, 'sfx', 0, 'foot', -13.0, 'schwerer Hieb (Varianten zur Aufnahme 4.9.6b)', [
        'Heavy broadsword swing, deep powerful whoosh through the air, no impact' + NO,
        'Massive two handed sword swung hard, low heavy air rush, no impact' + NO,
    ]),
    ('k.parry', 'kampf', 0.7, 1, 80, False, 'sfx', 0, 'foot', -13.0, 'Parade Metall auf Metall', [
        'Two steel swords clashing in a parry, bright metallic ring with a short ringing tail' + NO,
        'Sabre blocking a sabre, sharp steel clang with scraping metal' + NO,
        'Heavy blade deflected by steel, hard metallic clash and short shimmer' + NO,
    ]),
    ('k.hit', 'kampf', 0.5, 1, 80, False, 'sfx', 0, 'foot', -13.0, 'Treffer am Körper', [
        'Sword strike hitting a body through leather armor, meaty thud impact, no metal ring' + NO,
        'Punchy body hit, heavy blow landing on cloth and leather, short and solid' + NO,
        'Blade cutting into a padded gambeson, dull fleshy impact' + NO,
    ]),
    ('k.musket', 'kampf', 1.2, 1, 80, False, 'sfx', 0, 'naval', -12.0, 'Musketenschuss', [
        'Flintlock musket firing, flint snap followed by a sharp black powder gunshot crack and a short outdoor tail' + NO,
        'Old musket shot outdoors, loud powder crack with a brief echo' + NO,
    ]),
    ('k.reload', 'kampf', 1.2, 1, 80, False, 'sfx', 0, 'foot', -17.0, 'Muskete nachladen', [
        'Reloading a flintlock musket, ramrod sliding and tapping in the barrel, metal clicks' + NO,
    ]),
    ('k.roll', 'kampf', 0.6, 1, 80, False, 'sfx', 0, 'foot', -17.0, 'Ausweichrolle', [
        'Quick dodge roll on the ground, cloth and leather rustle with a soft body thump' + NO,
    ]),
    ('k.hurt', 'kampf', 0.5, 1, 80, False, 'sfx', 0, 'foot', -13.0, 'Spielfigur getroffen (ohne Stimme)', [
        'Character getting hit hard, dull punch impact on leather and cloth, short, no vocal grunt' + NO,
        'Heavy blow landing on a padded coat, thick muffled thump, no vocal sound' + NO,
    ]),
    # 4.9.8a-Fix: Lichtkunst und Ultimate-Einblendung ohne Glocken, Glockenspiel oder Chor
    ('k.cast_light', 'kampf', 1.2, 1, 96, False, 'sfx', 0, 'foot', -14.0, 'Lichtkunst (Priester, Licht-Faji) ohne Glocke', [
        'Dark fantasy light magic spell cast, deep whoosh building into a warm radiant energy burst, airy crackle, no bells, no chimes,'
        ' no choir, no ringing' + NO,
        'Holy light energy blast released by a warrior, low rumbling surge and a bright crackling flare, short, no bells, no chimes,'
        ' no choir, no ringing' + NO,
    ]),
    ('k.cutin', 'kampf', 1.2, 2, 96, False, 'sfx', 0, 'foot', -14.0, 'Ultimate-Einblendung: Wucht ohne Klingeln', [
        'Cinematic heavy whoosh rushing into a deep powerful impact hit, dark and gritty, no ringing, no bell, no metal clang, short tail' + NO,
    ]),
    # --- Insel-Zonen -------------------------------------------------------------------------------------------------------------
    ('z.surf', 'zonen', 6.0, 2, 112, True, 'ambience', 0, 'foot', -22.0, 'Meeresbrandung an der Küste (Schleife)', [
        'Natural ocean waves breaking on a sandy beach and rocks, rolling surf and wash, close coastal perspective, continuous, no wind gusts, no seagulls' + NO,
    ]),
    ('z.fire', 'zonen', 6.0, 1, 80, True, 'ambience', 0, 'foot', -23.0, 'Kaminfeuer (Schleife, Punktquelle)', [
        'Warm crackling fireplace fire, logs popping and hissing, close, continuous' + NO,
    ]),
    ('z.creak', 'zonen', 1.2, 1, 80, False, 'ambience', 0, 'foot', -18.0, 'Steg- und Tau-Knarzen', [
        'Wooden pier planks and mooring ropes creaking under strain, single creak, no water' + NO,
        'Thick hemp mooring rope stretching and creaking on a wooden bollard, single sound' + NO,
        'Old wooden jetty boards groaning under weight, single slow creak' + NO,
    ]),
    ('z.gull', 'zonen', 1.2, 1, 80, False, 'ambience', 0, 'naval', -18.0, 'Möwenruf', [
        'Single seagull call over a harbor, natural, medium distance, no other birds' + NO,
        'Two short seagull cries in the air above the sea, natural, no other birds' + NO,
        'One long seagull call far above the water, natural, no other birds' + NO,
    ]),
    ('z.fountain', 'zonen', 6.0, 1, 80, True, 'ambience', 0, 'foot', -24.0, 'Brunnen (Schleife, Punktquelle)', [
        'Stone fountain water trickling and splashing into a basin, gentle and continuous' + NO,
    ]),
    ('z.anvil', 'zonen', 1.0, 1, 80, False, 'ambience', 0, 'foot', -18.0, 'Hammer auf Amboss', [
        'Blacksmith hammer striking an anvil, single ringing metallic clang' + NO,
        'Smith hitting hot iron on an anvil twice, ringing metal' + NO,
    ]),
    ('z.tavern', 'zonen', 6.0, 2, 96, True, 'ambience', 0, 'foot', -23.0, 'Schankraum ohne Stimmen (Schleife)', [
        'Cozy pirate tavern room tone without any speech: wooden mugs clinking, chairs creaking, footsteps on floorboards, muffled crackling hearth, continuous, absolutely no talking' + NO,
    ]),
    ('z.cathedral', 'zonen', 6.0, 2, 96, True, 'ambience', 0, 'foot', -24.0, 'Kathedrale und Krypta: Steinraum mit kühlem Wind (Schleife)', [
        'Vast stone cathedral interior room tone with a cold breeze drifting through high arches, deep reverberant hush, continuous, no choir' + NO,
    ]),
    ('z.night', 'zonen', 6.0, 2, 96, True, 'ambience', 0, 'foot', -24.0, 'Nacht im Inselinneren: ruhig, rauscharm (4.9.8a-Fix)', [
        'Calm quiet island night ambience inland, very soft distant crickets and a faint gentle breeze in leaves, low noise, peaceful,'
        ' sparse, seamless loop, no ocean, no hiss' + NO,
    ]),
    ('z.day', 'zonen', 6.0, 2, 96, True, 'ambience', 0, 'foot', -24.0, 'Tag im Inselinneren: Wind und Vögel (Schleife)', [
        'Sunny island daytime ambience inland, soft wind through palm leaves and distant songbirds, no seagulls, no ocean, continuous' + NO,
    ]),
    ('z.bell', 'zonen', 2.5, 1, 80, False, 'ambience', 0, 'naval', -20.0, 'Hafenglocke', [
        'Single strike of a large bronze harbor bell, rich ringing tail' + NO,
    ]),
    # --- Welt & Oberfläche -------------------------------------------------------------------------------------------------------
    ('u.chest', 'welt', 1.5, 1, 64, False, 'sfx', 0, 'foot', -17.0, 'Schatztruhe öffnen', [
        'Heavy wooden treasure chest unlocking, iron lock click then creaking lid opening' + NO,
    ]),
    ('u.coins', 'welt', 0.6, 1, 64, False, 'sfx', 0, 'foot', -18.0, 'Münzen und Beute', [
        'Handful of gold coins jingling into a leather pouch' + NO,
        'Few gold coins clinking together in a hand' + NO,
    ]),
    ('u.equip_leather', 'welt', 0.7, 1, 64, False, 'ui', 0, 'foot', -20.0, 'Ausrüstung anlegen (Leder)', [
        'Putting on a leather armor piece, leather creak and buckle strap tightening' + NO,
    ]),
    ('u.equip_metal', 'welt', 0.7, 1, 64, False, 'ui', 0, 'foot', -20.0, 'Ausrüstung anlegen (Metall)', [
        'Equipping a metal armor plate, soft clank of steel plates and a buckle click' + NO,
    ]),
    ('u.quest_accept', 'welt', 1.5, 1, 64, False, 'ui', 0, 'foot', -19.0, 'Auftrag angenommen (tiefer Gong)', [
        'Deep soft gong hit with warm low resonance, solemn single strike, no melody' + NO,
    ]),
    ('u.quest_done', 'welt', 2.5, 1, 64, False, 'ui', 0, 'foot', -19.0, 'Auftrag erledigt (Glocke und Siegel)', [
        'Small bronze bell ring followed by a heavy wax seal stamp pressed on parchment, solemn and satisfying, no melody' + NO,
    ]),
    ('u.drink', 'welt', 1.0, 1, 64, False, 'sfx', 0, 'foot', -18.0, 'Trank oder Rum trinken', [
        'Uncorking a glass bottle with a pop and liquid sloshing inside as it is tipped, no human sound' + NO,
    ]),
    ('u.dig', 'welt', 1.0, 1, 64, False, 'sfx', 0, 'foot', -17.0, 'Graben (Schatzsuche)', [
        'Shovel digging into wet sand, single scoop thrown aside' + NO,
    ]),
    ('u.click', 'welt', 0.5, 1, 64, False, 'ui', 0, 'foot', -22.0, 'Oberfläche: Klick', [
        'Single crisp dry wooden click, close-miked, extremely short, instant silence afterwards, no reverb, no room tone, no background noise' + NO,
    ]),
    ('u.hover', 'welt', 0.5, 1, 64, False, 'ui', 0, 'foot', -26.0, 'Oberfläche: Hover', [
        'Single tiny soft dry tick of a fingertip on wood, close-miked, extremely short, instant silence afterwards, no reverb, no room tone, no background noise' + NO,
    ]),
    ('u.back', 'welt', 0.5, 1, 64, False, 'ui', 0, 'foot', -22.0, 'Oberfläche: Zurück', [
        'Soft low wooden tap, subtle short user interface sound' + NO,
    ]),
    ('u.map', 'welt', 0.8, 1, 64, False, 'ui', 0, 'foot', -20.0, 'Seekarte aus Pergament öffnen', [
        'Old parchment sea chart unfolding, dry paper rustle' + NO,
    ]),
    ('u.levelup', 'welt', 2.0, 1, 64, False, 'ui', 0, 'foot', -18.0, 'Stufenaufstieg (Gong mit Glanz)', [
        'Deep resonant gong swell with a shimmering metallic sparkle tail, majestic, no melody' + NO,
    ]),
]

# 4.9.8a-Fix: diese Klänge kommen aus `qa_tmp/498a_fix_raw/` (neu oder neu erzeugt), alle anderen aus `qa_tmp/498a_raw/`
FIX_IDS = frozenset({'w.wind_deep', 'w.gust', 's.cannon', 's.landhit', 's.bow', 's.sailwind', 's.sea', 'z.night', 'k.cast_light', 'k.cutin',
                     # Klick und Hover trocken neu (die Rohklänge 4.9.8a trugen 0,5 s Rauschen hinter dem Klick); „Zurück“ kam zweimal stumm
                     # zurück und bleibt die alte Aufnahme – Schnitt am Anschlag und nach 120 ms erledigt dort das Rauschen
                     'u.click', 'u.hover'})

GROUPS = {'wetter': 'Gewitter & Wetter', 'see': 'Seegefecht & Schiff', 'kampf': 'Nahkampf', 'zonen': 'Insel-Zonen', 'welt': 'Welt & Oberfläche'}


def clips(only_fix=False):
    """Alle einzelnen Clips (Kennung der Datei, Eintrag, Prompt) in fester Reihenfolge (`only_fix`: nur die des 4.9.8a-Fix)."""
    out = []
    for e in SOUNDS:
        if only_fix and e[0] not in FIX_IDS:
            continue
        sid, prompts = e[0], e[11]
        for i, p in enumerate(prompts):
            name = sid.replace('.', '_') + (f'_{i + 1}' if len(prompts) > 1 else '')
            out.append((name, e, p))
    return out
