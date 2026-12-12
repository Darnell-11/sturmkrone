# -*- coding: utf-8 -*-
"""Patch 4.9.8a – Liste der ElevenLabs-Klänge (eine Quelle für Erzeugung, Nachbearbeitung, Manifest und Hörprobe-Board).

Jeder Eintrag: Kennung im Spiel (Vertrag mit `src/data/islandAudio.ts`, `src/audio/audio.ts`), Gruppe, Dauer der Anfrage (s), Kanäle,
kbit/s, Schleife, Bus, Pegel im Spiel (dB), Reichweite (`foot` 90 m / `naval` 650 m), Ziel-Lautheit (LUFS) und je Variante ein Prompt.
Prompt-Regel: reine, trockene, filmreife Effekte, nie Musik, nie Sprache.
"""

NO = ', no music, no voices, no speech'

# (Kennung, Gruppe, Dauer, Kanäle, kbit/s, Schleife, Bus, Pegel dB, Reichweite, Ziel-LUFS, Beschreibung, [Prompts je Variante])
SOUNDS = [
    # --- Gewitter & Wetter -------------------------------------------------------------------------------------------------------
    ('w.strike', 'wetter', 2.0, 2, 112, False, 'sfx', -2, 'naval', -12.0, 'Blitzeinschlag nah mit Druckwelle', [
        'Close violent lightning strike, sharp electric crackling whip followed by a heavy booming pressure wave, outdoor storm, cinematic dry sound effect' + NO,
        'Lightning bolt hitting very close, searing high voltage snap and an explosive thunder blast with a short rumble tail, cinematic sound effect' + NO,
    ]),
    ('w.thunder', 'wetter', 5.0, 2, 112, False, 'ambience', -2, 'naval', -16.0, 'Donnergrollen fern', [
        'Distant deep rolling thunder over the open sea, long low growl slowly fading out, cinematic storm sound effect' + NO,
        'Very far away low thunder rumble with slow heavy decay, ominous, cinematic sound effect' + NO,
        'Medium distance thunder crack followed by a long rolling rumble across the sky, cinematic sound effect' + NO,
    ]),
    ('w.rain_soft', 'wetter', 6.0, 2, 96, True, 'ambience', -6, 'foot', -22.0, 'Regen weich (Schleife)', [
        'Soft steady rain falling on wooden roofs and cobblestones, gentle continuous ambience, no thunder' + NO,
    ]),
    ('w.rain_heavy', 'wetter', 6.0, 2, 96, True, 'ambience', -4, 'foot', -20.0, 'Regen dicht (Schleife)', [
        'Heavy dense rain downpour splashing on stone and wood, continuous storm rain ambience, no thunder' + NO,
    ]),
    ('w.wind_storm', 'wetter', 6.0, 2, 96, True, 'ambience', -5, 'foot', -20.0, 'Sturmwind pfeifend (Schleife)', [
        'Howling whistling storm wind gusting through ship rigging and narrow streets, continuous ambience, no rain' + NO,
    ]),
    # --- Seegefecht & Schiff -----------------------------------------------------------------------------------------------------
    ('s.cannon', 'see', 2.0, 1, 80, False, 'sfx', 0, 'naval', -12.0, 'Kanonenschuss mit Wasserhall', [
        'Single 18th century ship cannon firing, powerful black powder blast with a punchy low boom and a short echo across open water, close' + NO,
        'Heavy naval cannon shot, deep explosive boom with crackling powder smoke and a rolling echo over the sea' + NO,
        'Old iron cannon firing from a wooden warship, sharp blast and deep thump, echo across the water' + NO,
    ]),
    ('s.woodhit', 'see', 1.2, 1, 80, False, 'sfx', 0, 'naval', -13.0, 'Kugel schlägt in Schiffsholz', [
        'Cannonball smashing into a wooden ship hull, loud crack with splintering wood shards flying' + NO,
        'Heavy impact on thick ship timber, wood breaking and splinters scattering' + NO,
    ]),
    ('s.splash', 'see', 1.2, 1, 80, False, 'sfx', -2, 'naval', -14.0, 'Kugel schlägt ins Wasser', [
        'Cannonball hitting the sea, heavy water impact with a tall splash fountain' + NO,
        'Large object plunging into the ocean, deep water impact and splashing spray falling back' + NO,
    ]),
    ('s.creak', 'see', 6.0, 1, 80, True, 'ambience', -8, 'foot', -22.0, 'Rumpf und Takelage knarren (Schleife)', [
        'Wooden sailing ship hull and rigging creaking and groaning in rolling waves, ropes straining, continuous, no water splashes' + NO,
    ]),
    ('s.sail', 'see', 1.5, 1, 80, False, 'sfx', -4, 'foot', -15.0, 'Segel setzen, Wind fängt sich', [
        'Canvas sail unfurling and snapping full as it catches the wind, ropes running through wooden blocks' + NO,
    ]),
    ('s.anchor', 'see', 2.5, 1, 80, False, 'sfx', -3, 'naval', -14.0, 'Ankerkette und Platsch', [
        'Heavy iron anchor chain rattling out quickly through a wooden hawse, ending with a deep splash into the sea' + NO,
    ]),
    ('s.whistle', 'see', 1.0, 1, 80, False, 'sfx', -6, 'naval', -16.0, 'pfeifende Kanonenkugel', [
        'Cannonball whistling past overhead, fast descending whoosh' + NO,
    ]),
    ('s.sink', 'see', 3.0, 1, 80, False, 'sfx', -2, 'naval', -14.0, 'Schiff sinkt', [
        'Large wooden ship sinking, deep groaning timber, cracking beams and gurgling water rushing in' + NO,
    ]),
    ('s.foghorn', 'see', 3.0, 1, 80, False, 'sfx', -2, 'naval', -15.0, 'Nebelhorn (Weltboss)', [
        'Very deep ominous ship foghorn blast across the sea, one long low tone' + NO,
    ]),
    ('s.roar', 'see', 2.5, 1, 80, False, 'sfx', -2, 'naval', -14.0, 'Seeungeheuer brüllt', [
        'Enormous sea monster roaring from the deep, guttural, wet and rumbling creature sound, no human voice' + NO,
    ]),
    # --- Nahkampf ----------------------------------------------------------------------------------------------------------------
    ('k.swing_light', 'kampf', 0.5, 1, 80, False, 'sfx', -6, 'foot', -14.0, 'leichter Hieb (Varianten zur Aufnahme 4.9.6b)', [
        'Fast light sabre swing through the air, sharp thin whoosh, no impact' + NO,
        'Quick thin blade slicing the air, short crisp swish, no impact' + NO,
    ]),
    ('k.swing_heavy', 'kampf', 0.6, 1, 80, False, 'sfx', -5, 'foot', -14.0, 'schwerer Hieb (Varianten zur Aufnahme 4.9.6b)', [
        'Heavy broadsword swing, deep powerful whoosh through the air, no impact' + NO,
        'Massive two handed sword swung hard, low heavy air rush, no impact' + NO,
    ]),
    ('k.parry', 'kampf', 0.7, 1, 80, False, 'sfx', -4, 'foot', -13.0, 'Parade Metall auf Metall', [
        'Two steel swords clashing in a parry, bright metallic ring with a short ringing tail' + NO,
        'Sabre blocking a sabre, sharp steel clang with scraping metal' + NO,
        'Heavy blade deflected by steel, hard metallic clash and short shimmer' + NO,
    ]),
    ('k.hit', 'kampf', 0.5, 1, 80, False, 'sfx', -5, 'foot', -14.0, 'Treffer am Körper', [
        'Sword strike hitting a body through leather armor, meaty thud impact, no metal ring' + NO,
        'Punchy body hit, heavy blow landing on cloth and leather, short and solid' + NO,
        'Blade cutting into a padded gambeson, dull fleshy impact' + NO,
    ]),
    ('k.musket', 'kampf', 1.2, 1, 80, False, 'sfx', -3, 'naval', -12.0, 'Musketenschuss', [
        'Flintlock musket firing, flint snap followed by a sharp black powder gunshot crack and a short outdoor tail' + NO,
        'Old musket shot outdoors, loud powder crack with a brief echo' + NO,
    ]),
    ('k.reload', 'kampf', 1.2, 1, 80, False, 'sfx', -8, 'foot', -16.0, 'Muskete nachladen', [
        'Reloading a flintlock musket, ramrod sliding and tapping in the barrel, metal clicks' + NO,
    ]),
    ('k.roll', 'kampf', 0.6, 1, 80, False, 'sfx', -8, 'foot', -16.0, 'Ausweichrolle', [
        'Quick dodge roll on the ground, cloth and leather rustle with a soft body thump' + NO,
    ]),
    ('k.hurt', 'kampf', 0.5, 1, 80, False, 'sfx', -5, 'foot', -14.0, 'Spielfigur getroffen (ohne Stimme)', [
        'Character getting hit hard, dull punch impact on leather and cloth, short, no vocal grunt' + NO,
        'Heavy blow landing on a padded coat, thick muffled thump, no vocal sound' + NO,
    ]),
    # --- Insel-Zonen -------------------------------------------------------------------------------------------------------------
    ('z.surf', 'zonen', 6.0, 2, 112, True, 'ambience', -2, 'foot', -18.0, 'Meeresbrandung an der Küste (Schleife)', [
        'Natural ocean waves breaking on a sandy beach and rocks, rolling surf and wash, close coastal perspective, continuous, no wind gusts, no seagulls' + NO,
    ]),
    ('z.fire', 'zonen', 6.0, 1, 80, True, 'ambience', -2, 'foot', -18.0, 'Kaminfeuer (Schleife, Punktquelle)', [
        'Warm crackling fireplace fire, logs popping and hissing, close, continuous' + NO,
    ]),
    ('z.creak', 'zonen', 1.2, 1, 80, False, 'ambience', -6, 'foot', -17.0, 'Steg- und Tau-Knarzen', [
        'Wooden pier planks and mooring ropes creaking under strain, single creak, no water' + NO,
        'Thick hemp mooring rope stretching and creaking on a wooden bollard, single sound' + NO,
        'Old wooden jetty boards groaning under weight, single slow creak' + NO,
    ]),
    ('z.gull', 'zonen', 1.2, 1, 80, False, 'ambience', -6, 'naval', -16.0, 'Möwenruf', [
        'Single seagull call over a harbor, natural, medium distance, no other birds' + NO,
        'Two short seagull cries in the air above the sea, natural, no other birds' + NO,
        'One long seagull call far above the water, natural, no other birds' + NO,
    ]),
    ('z.fountain', 'zonen', 6.0, 1, 80, True, 'ambience', -4, 'foot', -20.0, 'Brunnen (Schleife, Punktquelle)', [
        'Stone fountain water trickling and splashing into a basin, gentle and continuous' + NO,
    ]),
    ('z.anvil', 'zonen', 1.0, 1, 80, False, 'ambience', -8, 'foot', -16.0, 'Hammer auf Amboss', [
        'Blacksmith hammer striking an anvil, single ringing metallic clang' + NO,
        'Smith hitting hot iron on an anvil twice, ringing metal' + NO,
    ]),
    ('z.tavern', 'zonen', 6.0, 2, 96, True, 'ambience', -4, 'foot', -21.0, 'Schankraum ohne Stimmen (Schleife)', [
        'Cozy pirate tavern room tone without any speech: wooden mugs clinking, chairs creaking, footsteps on floorboards, muffled crackling hearth, continuous, absolutely no talking' + NO,
    ]),
    ('z.cathedral', 'zonen', 6.0, 2, 96, True, 'ambience', -4, 'foot', -22.0, 'Kathedrale und Krypta: Steinraum mit kühlem Wind (Schleife)', [
        'Vast stone cathedral interior room tone with a cold breeze drifting through high arches, deep reverberant hush, continuous, no choir' + NO,
    ]),
    ('z.night', 'zonen', 6.0, 2, 96, True, 'ambience', -5, 'foot', -22.0, 'Nacht im Inselinneren: Grillen und Wind (Schleife)', [
        'Warm island night ambience, crickets chirping in grass with a soft gentle breeze, continuous' + NO,
    ]),
    ('z.day', 'zonen', 6.0, 2, 96, True, 'ambience', -5, 'foot', -22.0, 'Tag im Inselinneren: Wind und Vögel (Schleife)', [
        'Sunny island daytime ambience inland, soft wind through palm leaves and distant songbirds, no seagulls, no ocean, continuous' + NO,
    ]),
    ('z.bell', 'zonen', 2.5, 1, 80, False, 'ambience', -8, 'naval', -16.0, 'Hafenglocke', [
        'Single strike of a large bronze harbor bell, rich ringing tail' + NO,
    ]),
    # --- Welt & Oberfläche -------------------------------------------------------------------------------------------------------
    ('u.chest', 'welt', 1.5, 1, 64, False, 'sfx', -4, 'foot', -15.0, 'Schatztruhe öffnen', [
        'Heavy wooden treasure chest unlocking, iron lock click then creaking lid opening' + NO,
    ]),
    ('u.coins', 'welt', 0.6, 1, 64, False, 'sfx', -6, 'foot', -16.0, 'Münzen und Beute', [
        'Handful of gold coins jingling into a leather pouch' + NO,
        'Few gold coins clinking together in a hand' + NO,
    ]),
    ('u.equip_leather', 'welt', 0.7, 1, 64, False, 'ui', -6, 'foot', -17.0, 'Ausrüstung anlegen (Leder)', [
        'Putting on a leather armor piece, leather creak and buckle strap tightening' + NO,
    ]),
    ('u.equip_metal', 'welt', 0.7, 1, 64, False, 'ui', -6, 'foot', -17.0, 'Ausrüstung anlegen (Metall)', [
        'Equipping a metal armor plate, soft clank of steel plates and a buckle click' + NO,
    ]),
    ('u.quest_accept', 'welt', 1.5, 1, 64, False, 'ui', -4, 'foot', -17.0, 'Auftrag angenommen (tiefer Gong)', [
        'Deep soft gong hit with warm low resonance, solemn single strike, no melody' + NO,
    ]),
    ('u.quest_done', 'welt', 2.5, 1, 64, False, 'ui', -4, 'foot', -16.0, 'Auftrag erledigt (Glocke und Siegel)', [
        'Small bronze bell ring followed by a heavy wax seal stamp pressed on parchment, solemn and satisfying, no melody' + NO,
    ]),
    ('u.drink', 'welt', 1.0, 1, 64, False, 'sfx', -6, 'foot', -17.0, 'Trank oder Rum trinken', [
        'Uncorking a glass bottle with a pop and liquid sloshing inside as it is tipped, no human sound' + NO,
    ]),
    ('u.dig', 'welt', 1.0, 1, 64, False, 'sfx', -6, 'foot', -16.0, 'Graben (Schatzsuche)', [
        'Shovel digging into wet sand, single scoop thrown aside' + NO,
    ]),
    ('u.click', 'welt', 0.5, 1, 64, False, 'ui', -10, 'foot', -20.0, 'Oberfläche: Klick', [
        'Very subtle soft wooden click, tiny and refined user interface sound' + NO,
    ]),
    ('u.hover', 'welt', 0.5, 1, 64, False, 'ui', -16, 'foot', -24.0, 'Oberfläche: Hover', [
        'Ultra soft faint tick, like a fingernail brushing fine parchment, very short' + NO,
    ]),
    ('u.back', 'welt', 0.5, 1, 64, False, 'ui', -10, 'foot', -20.0, 'Oberfläche: Zurück', [
        'Soft low wooden tap, subtle short user interface sound' + NO,
    ]),
    ('u.map', 'welt', 0.8, 1, 64, False, 'ui', -6, 'foot', -18.0, 'Seekarte aus Pergament öffnen', [
        'Old parchment sea chart unfolding, dry paper rustle' + NO,
    ]),
    ('u.levelup', 'welt', 2.0, 1, 64, False, 'ui', -3, 'foot', -15.0, 'Stufenaufstieg (Gong mit Glanz)', [
        'Deep resonant gong swell with a shimmering metallic sparkle tail, majestic, no melody' + NO,
    ]),
]

GROUPS = {'wetter': 'Gewitter & Wetter', 'see': 'Seegefecht & Schiff', 'kampf': 'Nahkampf', 'zonen': 'Insel-Zonen', 'welt': 'Welt & Oberfläche'}


def clips():
    """Alle einzelnen Clips (Kennung der Datei, Eintrag, Prompt) in fester Reihenfolge."""
    out = []
    for e in SOUNDS:
        sid, prompts = e[0], e[11]
        for i, p in enumerate(prompts):
            name = sid.replace('.', '_') + (f'_{i + 1}' if len(prompts) > 1 else '')
            out.append((name, e, p))
    return out
