// Landungsboote der Truppen (Update 6.0): das Ruderboot der Reede (`world/tenderLive.ts`), geladen erst mit der ersten Landung und freigegeben mit der
// letzten Darstellung, die eines zeigt. Vorher setzten die Angreifer einer Belagerung ohne sichtbares Boot über.
import { Group, type Mesh, type Object3D } from 'three';
import { assetPool } from '../../core/assetStreamingPool';
import { clearShadowMapAfterDraw, disposeObject } from '../../render/dispose';
import { disposeTender, loadTender, type TenderAsset } from '../../world/tenderLive';
import { TENDER } from '../../world/tenderBoat';

export interface BoatPose { x: number; y: number; z: number; yaw: number }

const KEY = 'truppen:boot', SCOPE = 'truppen:boot';
let users = 0;

/** Boote einer Truppen-Darstellung */
export class LandingBoats {
  private readonly boats: Group[] = [];
  private asset: TenderAsset | null = null;
  private wanted = false;
  private over = false;

  constructor(private readonly parent: Object3D) {}

  /** Boot Nr. `i` setzen (`y` = Wasserlinie); null = ausblenden */
  set(i: number, p: BoatPose | null, t: number) {
    let b = this.boats[i];
    if (!p) { if (b) b.visible = false; return; }
    if (!this.wanted) {
      this.wanted = true; users++;
      assetPool.get(KEY, loadTender, { scope: SCOPE, bytes: (v: TenderAsset) => v.bytes, dispose: disposeTender })
        .then((a) => { if (!this.over) { this.asset = a; for (const g of this.boats) if (g) this.fill(g); } }).catch((e: unknown) => console.warn('Landungsboot fehlt:', e));
    }
    if (!b) { b = this.boats[i] = new Group(); b.name = 'landungsboot'; b.rotation.order = 'YXZ'; this.parent.add(b); this.fill(b); }
    b.visible = true;
    b.position.set(p.x, p.y - TENDER.draft + Math.sin(t * 1.3 + i * 1.7) * 0.03, p.z);
    b.rotation.set(Math.sin(t * 0.9 + i) * 0.015, p.yaw, Math.sin(t * 1.1 + i * 2.3) * 0.03);
  }

  private fill(g: Group) {
    if (!this.asset || g.children.length) return;
    const c = this.asset.tpl.clone(true);
    c.traverse((o: Object3D) => { if ((o as Mesh).isMesh) clearShadowMapAfterDraw(o); });
    g.add(c);
  }

  dispose() {
    if (this.over) return;
    this.over = true;
    for (const b of this.boats) if (b) disposeObject(b);
    this.boats.length = 0; this.asset = null;
    if (this.wanted && --users === 0) assetPool.leaveScope(SCOPE);
  }
}
