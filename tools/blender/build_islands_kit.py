# Insel-Kit 6.0 (Blender 5.3, headless):
#   blender --background --factory-startup --python tools/blender/build_islands_kit.py -- bau [id …|alle] [--bild] [--schnell]
#   blender --background --factory-startup --python tools/blender/build_islands_kit.py -- natur [id …|alle] [--schritt=form|atlas|bild]
# Danach: node tools/islands600/pack.mjs (Verdichten, Atlanten, kit.json) und node tools/islands600/check.mjs (Prüfung).
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'islands600')); sys.dont_write_bytecode = True
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if args and args[0] == 'natur':
    import natur; natur.main(args[1:])
else:
    import bau; bau.main(args[1:] if args and args[0] == 'bau' else args)
