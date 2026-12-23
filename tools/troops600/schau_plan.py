import sys
from schau import *
from plan import *
typ = sys.argv[1]; HUTE = {'schwert': ('kapitaen', 'marine'), 'musketier': ('dreispitz', 'england'), 'schlaeger': ('helm', 'deutschland')}[typ]; P = {**PLAN[typ]}; bl = [('ruhe', 1), ('bereit', .3), ('gehen', .2), ('gehen', .7), ('traben', .15), ('laufen', .1), ('laufen', .37)]; bl += {'schwert': [('angriff1', .2), ('angriff1', .36), ('angriff1', .5), ('angriff2', .25), ('angriff2', .38), ('treffer', .25)], 'musketier': [('angriff1', .2), ('angriff1', .52), ('angriff1', .61), ('angriff1', 1.0), ('angriff1', 1.4), ('treffer', .25)], 'schlaeger': [('angriff1', .22), ('angriff1', .42), ('angriff2', .27), ('angriff2', .40), ('angriff2', .5), ('treffer', .25)]}[typ]
L = []
for i, (n, t) in enumerate(bl): halte.fehlt = 0; W = P[n]['f'](t); r = i // 7; L.append((typ, HUTE[0], HUTE[1], W, (i % 7) * 1.55, r * -2.2, i % 4, (i % 3) * .5 - .2, .75 if len(sys.argv) < 3 else float(sys.argv[2]))); print(n, t, 'fehlt %.3f' % halte.fehlt)
zeige(L, f'plan_{typ}.jpg', 2000, 1000, 9, 1.55, 24, 11.2, 4.65)
