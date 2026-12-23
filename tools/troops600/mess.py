from rig import *
def fk(n):
    d,Q,H=clip(n); return d,np.stack([welt(q,h) for q,h in zip(Q,H)])
for n in ('02_walk','03_jog','04_sprint','Running_HoldingRifle','Walking_A'):
    d,W=fk(n); v=[]
    for f in ('J_Bip_L_ToeBase','J_Bip_R_ToeBase'):
        p=W[:,IX[f],:3,3]; y=p[:,1]; vz=np.gradient(p[:,2])*FPS; m=y<y.min()+.02; v.append((round(np.median(vz[m]),2), m.sum()))
    print(n,round(d,2),'Standfuß-Tempo',v,'Hüfte',W[:,0,:3,3].min(0).round(3),W[:,0,:3,3].max(0).round(3))
for n in ('10_attack_1h_a','11_attack_1h_b','12_attack_2h_heavy','Melee_2H_Attack_Stab','Melee_1H_Attack_Stab'):
    d,W=fk(n); p=W[:,IX['J_Bip_R_Hand']] @ np.array([0,.067,0,1.]); tip=W[:,IX['J_Bip_R_Hand']]@ (mat:=np.block([[qm(J['slot']['r']['q'])@np.array([0,.7,0])+np.array([0,.067,0]),1.]]).ravel()); s=np.linalg.norm(np.gradient(tip[:,:3],axis=0),axis=1)*FPS; print(n,round(d,2),'Spitzen-Tempo max bei',s.argmax()/FPS,s.max().round(1),[int(x) for x in s], 'H',W[:,0,:3,3].min(0).round(2),W[:,0,:3,3].max(0).round(2))
