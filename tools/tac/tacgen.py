#!/usr/bin/env python3
"""Tac generator: data tactics (CTacticalOrder/CTacticalSet + CTargetFind) for unit abilities
that have no tactical AI yet.

Usage: tacgen.py <repo> <outdir>      repo = tiberium | allraces (see REPO_MODS)
Env:   TACGEN_ROOT  folder that holds the crossover-* clones (default /home/user/)
       SC2DATA      clone of github.com/Talv/sc2-data (GameData XML of the Blizzard mods)
Writes <outdir>/plan.json (every ability with its decision and reason), <mod>.xml (the
TacTacticalData.xml content per data mod), edits.json (unit TacticalAI / TacticalAIThink
changes, applied by tacapply.py) and extend.json (existing sets that get new orders).
Run it again after applying: a clean result has no "new" entries.
Rules and their limits: crossover-library/docs/TACAI.md."""
import re, glob, json, os, sys, collections
import xml.etree.ElementTree as ET

H = os.environ.get('TACGEN_ROOT', '/home/user/')
REPO_MODS = {
    'tiberium': ['crossover-tiberium/mods/tib-data'],
    'allraces': ['crossover-allraces/mods/' + m for m in ['AllRaces-Data', 'Dragons-Data', 'Hybrids-Data', 'Luxoria-Data', 'Synoid-Data', 'TalDarim-Data', 'UED-Data', 'Umojan-Data', 'UPL-Data', 'scion-data']],
}
LIB = ['crossover-library/mods/' + os.path.basename(p)[:-7] for p in glob.glob(H + 'crossover-library/mods/*.SC2Mod')]


def mod_files(m):
    out = []
    p = H + m + '.SC2Mod'
    if not os.path.isdir(p):
        return out
    for b in os.listdir(p):
        if b.lower() != 'base.sc2data':
            continue
        for root in glob.glob(p + '/' + b + '/GameData*'):
            if os.path.isdir(root):
                out += glob.glob(root + '/**/*.xml', recursive=True)
            elif root.endswith('.xml'):
                out.append(root)
    return out


def parse(f):
    try:
        return ET.parse(f).getroot()
    except Exception:
        try:
            return ET.fromstring(open(f, 'rb').read().decode('utf-8', 'replace').encode())
        except Exception:
            return None


FAMS = ['CUnit', 'CAbil', 'CEffect', 'CBehavior', 'CValidator', 'CActor', 'CModel', 'CButton', 'CWeapon', 'CTactical', 'CTargetFind', 'CTargetSort', 'CMover', 'CRequirement', 'CUpgrade', 'CSound', 'CTurret', 'CFootprint', 'CAlert', 'CItem', 'CRace', 'CCamera', 'CLight', 'CTexture', 'CKinetic', 'CLoot', 'CCursor', 'CBeam']


def fam(tag):
    for f in FAMS:
        if tag.startswith(f):
            return f
    return tag


class Cat:
    def __init__(self):
        self.el = collections.defaultdict(list)   # id -> [(tag, elem, src)]
        self.default = {}                          # tag -> elem (class default)

    def add(self, root, src):
        for e in root:
            i = e.get('id')
            if e.get('default') == '1' and not i:
                self.default[e.tag] = e
                continue
            if i:
                self.el[(fam(e.tag), i)].append((e.tag, e, src))

    def key(self, i, f=None):
        if isinstance(i, tuple):
            return i
        if f:
            return (f, i)
        for ff in ('CUnit', 'CAbil', 'CEffect', 'CBehavior', 'CValidator', 'CWeapon', 'CTactical', 'CTargetFind', 'CMover'):
            if (ff, i) in self.el:
                return (ff, i)
        return (None, i)

    def tag(self, i, f=None):
        k = self.key(i, f)
        return self.el[k][-1][0] if k in self.el else None

    def src(self, i, f=None):
        k = self.key(i, f)
        return self.el[k][-1][2] if k in self.el else None

    def chain(self, i, depth=0, f=None):
        """elements for id i, newest first, then parents."""
        k = self.key(i, f)
        if depth > 8 or k not in self.el:
            return []
        out = [e for _, e, _ in reversed(self.el[k])]
        par = None
        for e in out:
            if e.get('parent'):
                par = e.get('parent')
                break
        if par:
            out += self.chain((k[0], par), depth + 1)
        return out

    def field(self, i, tag, index=None, attr='value', f=None):
        for e in self.chain(i, f=f):
            for c in e:
                if c.tag == tag and (index is None or c.get('index') == index):
                    v = c.get(attr)
                    if v is not None:
                        return v
        return None

    def fields(self, i, tag):
        out = []
        for e in self.chain(i):
            for c in e:
                if c.tag == tag:
                    out.append(c)
        return out

    def flag(self, i, name, f='CAbil'):
        return self.field(i, 'Flags', name, f=f) == '1'


def load(repo):
    C = Cat()
    srcs = []
    for f in sorted(glob.glob(os.environ.get('SC2DATA', '/tmp/ext/sc2-data') + '/mods/*/base.sc2data/GameData/*.xml')):
        srcs.append((f, 'blz'))
    for m in LIB:
        for f in mod_files(m):
            srcs.append((f, 'lib'))
    if repo == 'allraces':
        for f in mod_files('crossover-tiberium/mods/tib-data'):
            srcs.append((f, 'dep'))
    for m in REPO_MODS[repo]:
        for f in mod_files(m):
            srcs.append((f, m.split('/')[-1]))
    for f, s in srcs:
        r = parse(f)
        if r is not None:
            C.add(r, s if s != 'blz' else 'blz:' + f.split('/mods/')[1].split('/')[0])
    return C


def galaxy_text(repo):
    t = ''
    repos = [repo] + (['tiberium'] if repo == 'allraces' else [])
    for f in [g for r in repos for g in glob.glob(H + 'crossover-' + r + '/mods/**/*.galaxy', recursive=True)]:
        if '/dist/' in f or not re.search(r'/[Tt]act|/tactical/', f):
            continue
        t += open(f, errors='replace').read()
    return t


# ---------------------------------------------------------------- filters
UTIL = re.compile(r'(Salvage|Recycle|Upgrade|LiftOff|Lift$|Land$|Cancel|Build|Research|Train|Rally|Harvest|Gather|Return|Unload|Load|Transport|Facing|Sell|Garrison|Evacuate|Dummy|Fake|Construct|Queue|Refund|Hangar|Rearm|Reload|Dock|Airport|Airpad|MatterReallocation|Uproot|Root|Situp|Sitting|Capture|Infiltrate|Repair Building|Promote|Veteran|Elite|Bounty|Beacon|Waypoint|PowerDown|PowerUp|Ammo$|Morph$|Disembark|Embark|Pickup|Drop[A-Z]?$|Pack|Unpack|Deploy(MCV|Base)|Engineer|Selfdestruct|SelfDestruct|Suicide|Detonate|Evac)', re.I)
STANCE = re.compile(r'(Stance|HoldFire|WeaponsFree|Hold(?!ing)|Passive|Aggressive|Guard(?!ian)|Formation|Retaliate|AutoAttack|Toggle(Weapon)?Target|SelectWeapon|Weapon(Swap|Switch|Select))', re.I)
HEAL = re.compile(r'(Heal|Repair|Restore|Mend|Regen|Cure|Rejuv|Medic|Medi|Fix|Nanite|Recover|Revive|Resurrect)', re.I)
MOBIL = re.compile(r'(Portal|Glide|Wormhole|Blink|Jump|Teleport|Dash|Leap|Warp(?!Prism)|Recall|Transit|Tunnel|Sprint|Escape|Phase|Chrono|Fly$|Rocket ?Pack|Jetpack)', re.I)
RETREAT = re.compile(r'(Recall|Escape|Retreat|Evade|Return)', re.I)
SUMMON = re.compile(r'(Summon|Spawn|Call|Mine|Turret|Plant|Ward|Totem|Clone|Hallucin|Decoy|Drone|Beacon|Construct)', re.I)
SCAN = re.compile(r'(Scan|Reveal|Detect|Observe|Sensor|Flare|Vision|Sight|Radar|Sonar)', re.I)
CLOAK = re.compile(r'(Cloak|Stealth|Invisib|Camo|Submerge|Burrow)', re.I)

ENEMY_EXCL = ['Self', 'Player', 'Ally', 'Neutral', 'Missile', 'Stasis', 'Dead', 'Hidden', 'Invulnerable']
ALLY_EXCL = ['Enemy', 'Neutral', 'Missile', 'Stasis', 'Dead', 'Hidden']


def split_filter(f):
    if not f:
        return [], []
    a, _, b = f.partition(';')
    return [x for x in a.split(',') if x and x != '-'], [x for x in b.split(',') if x]


def join_filter(req, exc):
    req = list(dict.fromkeys(req))
    exc = list(dict.fromkeys(exc))
    return (','.join(req) if req else '-') + ';' + ','.join(exc)


def effect_tree(C, eid, depth=0, seen=None):
    """walk the effect chain: yields (effect id, tag)."""
    seen = seen if seen is not None else set()
    if not eid or eid in seen or depth > 6:
        return
    seen.add(eid)
    t = C.tag(eid, "CEffect")
    if not t:
        return
    yield eid, t
    for e in C.chain(eid, f="CEffect")[:3]:
        for c in e.iter():
            for k in ('value', 'Effect'):
                v = c.get(k)
                if v and v != eid and re.match(r'^[A-Za-z0-9_@]+$', v) and C.tag(v, "CEffect") and C.tag(v, "CEffect").startswith('CEffect'):
                    yield from effect_tree(C, v, depth + 1, seen)
            if c.tag in ('Effect', 'EffectArray', 'CaseArray', 'CaseDefault', 'PeriodicEffectArray', 'InitialEffect', 'FinalEffect', 'ExpireEffect', 'ImpactEffect', 'LaunchEffect', 'PeriodicEffect') and c.get('value'):
                v = c.get('value')
                if C.tag(v, "CEffect") and C.tag(v, "CEffect").startswith('CEffect'):
                    yield from effect_tree(C, v, depth + 1, seen)


def area_radius(C, eid):
    best = 0.0
    for e in C.chain(eid, f="CEffect")[:4]:
        for c in e:
            if c.tag == 'AreaArray':
                try:
                    best = max(best, float(c.get('Radius') or 0))
                except ValueError:
                    pass
    return best


def effect_info(C, root):
    info = {'damage': False, 'heal': False, 'create': False, 'teleport': False, 'areas': [], 'buff': False, 'enemy_area': False, 'ally_area': False}
    for eid, t in effect_tree(C, root):
        if t == 'CEffectDamage':
            info['damage'] = True
        elif t == 'CEffectModifyUnit':
            for e in C.chain(eid, f="CEffect")[:3]:
                for c in e.iter('VitalArray'):
                    try:
                        if float(c.get('Change') or 0) > 0 and c.get('index') in ('Life', 'Shields', None):
                            info['heal'] = True
                    except ValueError:
                        pass
        elif t in ('CEffectCreateUnit', 'CEffectCreatePersistent', 'CEffectCreateHealer'):
            info['create'] = info['create'] or t == 'CEffectCreateUnit'
            if t == 'CEffectCreateHealer':
                info['heal'] = True
        elif t == 'CEffectTeleport':
            info['teleport'] = True
        elif t == 'CEffectApplyBehavior':
            info['buff'] = True
        elif t == 'CEffectEnumArea':
            r = area_radius(C, eid)
            sf = C.field(eid, 'SearchFilters', f="CEffect") or ''
            req, exc = split_filter(sf)
            if r > 0:
                info['areas'].append((eid, r, sf))
                if 'Enemy' in exc or ('Player' in req or 'Ally' in req):
                    info['ally_area'] = True
                else:
                    info['enemy_area'] = True
    return info


def unit_domain(C, u):
    planes = set()
    for e in C.chain(u, f="CUnit"):
        for c in e:
            if c.tag == 'PlaneArray' and c.get('value') == '1':
                planes.add(c.get('index'))
    if 'Air' in planes:
        return 'air'
    mover = C.field(u, 'Mover', f="CUnit") or ''
    if 'Fly' in mover or 'Air' in mover:
        return 'air'
    if re.search(r'Naval|Water|Amphib|Hover|Sea|Boat', mover, re.I):
        return 'naval'
    return 'ground'


def unit_speed(C, u):
    try:
        return float(C.field(u, 'Speed', f="CUnit") or 0)
    except ValueError:
        return 0.0


def unit_abils(C, u):
    out = []
    for e in reversed(C.chain(u, f="CUnit")):          # parents first
        for c in e:
            if c.tag == 'AbilArray' and c.get('Link'):
                if c.get('removed') == '1':
                    if c.get('Link') in out:
                        out.remove(c.get('Link'))
                elif c.get('Link') not in out:
                    out.append(c.get('Link'))
    return out


def unit_buttons(C, u):
    s = set()
    for e in C.chain(u, f="CUnit"):
        for c in e.iter():
            if c.tag in ('LayoutButtons', 'AbilCmd'):
                v = (c.get('AbilCmd') or (c.get('value') if c.tag == 'AbilCmd' else '') or '').split(',')[0]
                if v:
                    s.add(v)
    return s


def unit_weapon_range(C, u):
    best = 0.0
    for e in C.chain(u, f="CUnit"):
        for c in e:
            if c.tag == 'WeaponArray' and c.get('Link'):
                try:
                    best = max(best, float(C.field(c.get('Link'), 'Range', f='CWeapon') or 0))
                except ValueError:
                    pass
    return best


def has_weapon(C, u):
    return any(c.tag == 'WeaponArray' and c.get('Link') for e in C.chain(u, f="CUnit") for c in e)


def is_structure(C, u):
    return C.field(u, 'Attributes', 'Structure', f="CUnit") == '1'


def tactical_abils(C, name, seen=None):
    seen = seen or set()
    if not name or name in seen:
        return set()
    seen.add(name)
    out = set()
    for e in C.chain(name, f="CTactical"):
        for c in e:
            if c.tag == 'Abil' and c.get('value'):
                out.add(c.get('value'))
            if c.tag == 'Array' and c.get('value'):
                out |= tactical_abils(C, c.get('value'), seen)
    return out


def rnd(r):
    """radius bucket used by the shared TacAI validators."""
    for b in (2, 3, 4, 5, 6, 8, 10, 12, 14):
        if r <= b + 0.01:
            return b
    return 14


# ---------------------------------------------------------------- classify
def classify(C, u, a, ctx):
    cls = C.tag(a, "CAbil")
    name = a
    if cls in ('CAbilMorphPlacement', 'CAbilBuild', 'CAbilTrain', 'CAbilResearch', 'CAbilTransport', 'CAbilQueue', 'CAbilRally', 'CAbilHarvest', 'CAbilWarpTrain', 'CAbilSpecialize', 'CAbilBuildable', 'CAbilStop', 'CAbilAttack', 'CAbilMove', 'CAbilAttackModifier', 'CAbilRedirectInstant', 'CAbilRedirectTarget', 'CAbilInventory', 'CAbilInteract', 'CAbilPawn', 'CAbilRevive', 'CAbilWarpable', 'CAbilLearn'):
        return None, 'utility class ' + str(cls)
    if UTIL.search(name) or re.search(r'(Stop$|Uncombine|Release|Detach|SpawnLarva|Disguise ?Cancel)', name):
        return None, 'utility by name'
    if STANCE.search(name):
        return None, 'stance or weapon choice (player preference)'
    if re.search(r'WeaponMode|ModeSw|WeaponSwitch|Loadout', name):
        return None, 'two weapon modes (needs a per-unit rule)'
    if re.search(r'(Remove$|Deactivate|Exit(?!.*Portal)|Dismount|Withdraw|Disabled|Unfuse|Priority|Toggle|Attune|Mod$|StayatRange|Tracking|RecallSpotter|AskForMount|Fusion$|ModeOff$)', name):
        return None, 'switch or setting (needs a per-unit rule)'
    if re.search(r'(SiegeMode|Stationarity|JudgementModeStart|VoidTrance)$', name) and cls != 'CAbilMorph':
        return None, 'mode with a separate cancel (needs a per-unit rule)'
    if name == 'AnathemaLightningStorm':
        return None, 'stuns the caster for 10 s (needs a per-unit rule)'
    if C.flag(a, 'AutoCastOn') or C.flag(a, 'AutoCast'):
        return None, 'autocast'
    cost_energy = C.field(a, 'Vital', 'Energy', f="CAbil") or ''
    # ---------------- target
    if cls == 'CAbilEffectTarget':
        root = C.field(a, 'Effect', '0', f="CAbil") or C.field(a, 'Effect', f="CAbil")
        info = effect_info(C, root)
        tf = C.field(a, 'TargetFilters', f="CAbil") or ''
        req, exc = split_filter(tf)
        cursor = C.field(a, 'CursorEffect', f="CAbil")
        if info['teleport'] or MOBIL.search(name):
            return None, 'mobility (point to move to needs a position rule)'
        ally = ('Enemy' in exc) or (('Player' in req or 'Ally' in req) and 'Enemy' not in req)
        if not ally and (info['heal'] or HEAL.search(name)) and not info['damage']:
            ally = True
        if ally:
            heal = info['heal'] or bool(HEAL.search(name))
            sreq = [x for x in req if x not in ('Player', 'Ally')]
            sexc = [x for x in exc if x != 'Self'] + ALLY_EXCL
            return {'kind': 'ally_heal' if heal else 'ally_buff', 'abil': a, 'filters': join_filter(sreq, sexc)}, 'ally target'
        if cursor and C.tag(cursor, "CEffect") == 'CEffectEnumArea':
            r = area_radius(C, cursor)
            if r >= 1.0:
                creq, cexc = split_filter(C.field(cursor, 'SearchFilters', f='CEffect') or '')
                allyarea = 'Enemy' in cexc or (('Player' in creq or 'Ally' in creq) and 'Enemy' not in creq)
                return {'kind': 'area', 'abil': a, 'effect': cursor, 'radius': r, 'min': 3 if r >= 2.5 else 2, 'ally': allyarea,
                        'far': join_filter(creq, cexc) if float(C.field(a, 'Range', f='CAbil') or 0) > 250 else None}, ('ally ' if allyarea else '') + 'area with cursor search %.1f' % r
        areas = [x for x in info['areas'] if x[1] >= 1.5]
        if areas and info['enemy_area'] and not cursor:
            # no cursor effect: aim at the enemy unit with most life, still a hit on a group.
            pass
        sreq = [x for x in req if x not in ('Enemy',)]
        sexc = [x for x in exc] + ENEMY_EXCL
        if info['create'] and not info['damage'] and not req and SUMMON.search(name):
            return {'kind': 'enemy_single', 'abil': a, 'filters': join_filter(sreq or ['Ground', 'Visible'], sexc + ['Structure']), 'sort': 'TSDistance'}, 'summon at the nearest enemy'
        if not req and not exc and not root:
            return None, 'no effect and no filters'
        if 'Visible' not in sreq:
            sreq.append('Visible')
        return {'kind': 'enemy_single', 'abil': a, 'filters': join_filter(sreq, sexc), 'sort': 'TSLifeLargestFirst'}, 'enemy target'
    # ---------------- instant
    if cls == 'CAbilEffectInstant':
        root = C.field(a, 'Effect', '0', f="CAbil") or C.field(a, 'Effect', f="CAbil")
        info = effect_info(C, root)
        if 'MorphTo' in name:
            return None, 'morph through an effect (needs a per-unit rule)'
        if info['teleport'] or (MOBIL.search(name) and not info['damage']):
            if RETREAT.search(name):
                return {'kind': 'retreat', 'abil': a}, 'escape when hurt'
            return None, 'mobility (instant move needs a position rule)'
        en = [x for x in info['areas'] if x[1] >= 1.0 and not (('Enemy' in split_filter(x[2])[1]) or 'Player' in split_filter(x[2])[0] or 'Ally' in split_filter(x[2])[0])]
        if en and (info['damage'] or not info['heal']):
            r = max(x[1] for x in en)
            if r > 20:
                return None, 'map-wide effect (needs a per-unit rule)'
            return {'kind': 'instant_enemies', 'abil': a, 'radius': rnd(r), 'min': 3 if r >= 3 else 2}, 'enemies round caster %.1f' % r
        if info['heal'] or HEAL.search(name):
            return {'kind': 'instant_heal', 'abil': a}, 'heal when hurt'
        if SCAN.search(name):
            return {'kind': 'instant_combat', 'abil': a}, 'scan in combat'
        return {'kind': 'instant_combat', 'abil': a}, 'self buff / summon in combat'
    # ---------------- behavior
    if cls == 'CAbilBehavior':
        if STANCE.search(name):
            return None, 'stance or weapon choice (player preference)'
        toggle = C.flag(a, 'Toggle')
        if CLOAK.search(name) and toggle:
            return {'kind': 'toggle_threat', 'abil': a}, 'cloak toggle by threat'
        if toggle:
            return {'kind': 'toggle_combat', 'abil': a}, 'toggle: on in combat, off when clear'
        return {'kind': 'instant_combat', 'abil': a}, 'timed buff in combat'
    # ---------------- morph
    if cls == 'CAbilMorph':
        tgt = None
        for e in C.chain(a, f="CAbil"):
            for c in e:
                if c.tag == 'InfoArray' and c.get('Unit'):
                    tgt = c.get('Unit')
                    break
            if tgt:
                break
        if not tgt or C.tag(tgt, 'CUnit') != 'CUnit':
            return None, 'morph target unknown'
        d0, d1 = unit_domain(C, u), unit_domain(C, tgt)
        s1 = unit_speed(C, tgt)
        if STANCE.search(name):
            return None, 'stance or weapon choice (player preference)'
        if d0 != d1:
            return None, 'transform %s->%s (needs a per-unit rule)' % (d0, d1)
        if CLOAK.search(name):
            return {'kind': 'morph_cloak', 'abil': a, 'to': tgt}, 'hide/burrow morph by threat'
        if s1 <= 0.01:
            rng = unit_weapon_range(C, tgt) or 8.0
            return {'kind': 'morph_deploy', 'abil': a, 'to': tgt, 'radius': rnd(rng)}, 'deploy when enemies in range %.1f' % rng
        if unit_speed(C, u) <= 0.01:
            rng = (unit_weapon_range(C, u) or 8.0) + 4
            return {'kind': 'morph_undeploy', 'abil': a, 'to': tgt, 'radius': rnd(rng)}, 'pack up when no enemies within %.1f' % rng
        return None, 'mobile mode switch (two combat modes, needs a per-unit rule)'
    if cls == 'CAbilArmMagazine':
        return {'kind': 'instant_combat', 'abil': a}, 'arm magazine in combat'
    if cls in ('CAbilAugment',):
        return {'kind': 'instant_combat', 'abil': a}, 'augment in combat'
    return None, 'class %s not handled' % cls


# ---------------------------------------------------------------- emit
STOCK_DATA_THINKS = {'AIThinkBaneling', 'AIThinkBattleCruiser', 'AIThinkCarrier', 'AIThinkCommandCenter', 'AIThinkGateway', 'AIThinkGhost', 'AIThinkHighTemplar', 'AIThinkImmortal', 'AIThinkInfestor', 'AIThinkNexus', 'AIThinkOrbitalCommand', 'AIThinkQueen', 'AIThinkRavager', 'AIThinkReaper', 'AIThinkSwarmHostMP', 'AIThinkUltralisk'}


def esc(v):
    return v.replace('&', '&amp;').replace('"', '&quot;').replace('<', '&lt;')


def orders_for(rule):
    """-> list of (order id, xml lines), list of (targetfind id, xml lines)"""
    a, k = rule['abil'], rule['kind']
    O, T = [], []
    def order(oid, cmd=0, tf=None, val=None, extra=None):
        if val == 'AICasterInCombat' and rule.get('unarmed'):   # the AI never counts a unit without weapons as fighting
            val = 'TacEnemyNear12N1' if tf else 'TacEnemyNear8N1'
        L = ['    <CTacticalOrder id="%s">' % oid, '        <Abil value="%s"/>' % a]
        if cmd:
            L.append('        <AbilCmdIndex value="%d"/>' % cmd)
        if tf:
            L.append('        <TargetFind value="%s"/>' % tf)
        if val:
            L.append('        <Validator value="%s"/>' % val)
        L += extra or []
        L.append('    </CTacticalOrder>')
        O.append((oid, L))
    def enum(tid, filters, sort=None, tval=None):
        L = ['    <CTargetFindEnumArea id="%s">' % tid, '        <Abil value="%s"/>' % a,
             '        <ExtendRadius value="1"/>', '        <SearchFlags index="ExtendByUnitRadius" value="1"/>',
             '        <AreaArray/>', '        <SearchFilters value="%s"/>' % esc(filters)]
        if tval:
            L.append('        <TargetValidator value="%s"/>' % tval)
        if sort:
            L += ['        <TargetSorts>', '            <SortArray value="%s"/>' % sort, '        </TargetSorts>']
        L.append('    </CTargetFindEnumArea>')
        T.append((tid, L))
    tid = 'Tac' + a
    if k == 'enemy_single':
        enum(tid, rule['filters'], rule.get('sort'))
        order(tid, tf=tid, val='AICasterInCombat')
    elif k == 'ally_heal':
        enum(tid, rule['filters'], 'TSLifeFraction', 'TacTargetHurt')
        order(tid, tf=tid)
    elif k == 'ally_buff':
        enum(tid, rule['filters'], 'TSDistance', 'TacTargetInCombat')
        order(tid, tf=tid)
    elif k == 'area' and rule.get('far'):
        # The best-point search never fires with an ability range above ~250: pick a unit that has a crowd around it
        T.append((tid + 'Cluster', ['    <CValidatorLocationEnumArea id="%sCluster" parent="HostileSearch">' % tid,
                                    '        <WhichLocation Value="TargetUnit"/>', '        <Count value="%d"/>' % rule['min'],
                                    '        <AreaArray Radius="%g"/>' % min(rule['radius'], 8),
                                    '        <SearchFilters value="%s"/>' % esc(rule['far']), '    </CValidatorLocationEnumArea>']))
        enum(tid, rule['far'], 'TSDistance', tid + 'Cluster')
        order(tid, tf=tid, val='AICasterInCombat' if rule.get('ally') else None)
    elif k == 'area':
        # stock EMP / PsiStorm: the search finds candidates, the best point scores them; a best point alone never fires
        T.append((tid + 'Search', ['    <CTargetFindEffect id="%sSearch">' % tid, '        <Effect value="%s"/>' % rule['effect'],
                                   '    </CTargetFindEffect>']))
        T.append((tid + 'Best', ['    <CTargetFindBestPoint id="%sBest">' % tid, '        <DamageBase value="20"/>',
                                 '        <Flags index="EvaluateCmd" value="1"/>',
                                 '        <MinCount value="%d"/>' % rule['min'], '        <MinScore value="1"/>',
                                 '        <Effect value="%s"/>' % rule['effect'], '    </CTargetFindBestPoint>']))
        T.append((tid, ['    <CTargetFindSet id="%s">' % tid, '        <Type value="Sequential"/>',
                        '        <Array value="%sSearch"/>' % tid, '        <Array value="%sBest"/>' % tid,
                        '    </CTargetFindSet>']))
        order(tid, tf=tid, val='AICasterInCombat' if rule.get('ally') else None)
    elif k == 'instant_enemies':
        order(tid, val='TacEnemyNear%dN%d' % (rule['radius'], rule['min']))
    elif k == 'instant_combat':
        order(tid, val='AICasterInCombat')
    elif k == 'instant_heal':
        order(tid, val='CasterLifeLT50Percent')
    elif k == 'retreat':
        order(tid, val='TacRetreat')
    elif k == 'toggle_combat':
        order(tid + 'On', val='AICasterInCombat')
        order(tid + 'Off', cmd=1, val='TacNoEnemyNear12')
    elif k == 'toggle_threat':
        order(tid + 'On', val='TacEnemyNear10N1')
        order(tid + 'Off', cmd=1, val='TacNoEnemyNear12')
    elif k == 'morph_deploy':
        order(tid, val='TacDeploy%d' % rule['radius'])
    elif k == 'morph_undeploy':
        order(tid, val='TacNoEnemyNear%d' % rule['radius'])
    elif k == 'morph_cloak':
        down = not re.search(r'Unburrow|BurrowUp|Up$|Emerge|Surface', a)
        order(tid, val='TacEnemyNear8N1' if down else 'TacNoEnemyNear12')
    else:
        raise ValueError(k)
    return O, T


def build(repo, plan, C, NAT):
    """-> {mod: {'orders':{}, 'tf':{}, 'sets':{}}}, unit edits"""
    out = collections.defaultdict(lambda: {'orders': {}, 'tf': {}, 'sets': {}})
    edits = []
    for e in plan:
        new = [x for x in e['abils'] if x['status'] == 'new']
        if not new:
            continue
        u, mod = e['unit'], e['mod']
        arr = []
        for x in new:
            O, T = orders_for(x['rule'])
            for oid, L in O:
                if C.tag(oid, 'CTactical'):
                    # an order of this name exists already: reuse it when it drives the same ability
                    if x['abil'] in tactical_abils(C, oid):
                        arr.append(oid)
                        continue
                    raise SystemExit('order id taken by another ability: ' + oid)
                out[mod]['orders'].setdefault(oid, L)
                arr.append(oid)
            for tid, L in T:
                out[mod]['tf'].setdefault(tid, L)
        tai = e['tai']
        explicit = any(c.tag == 'TacticalAI' for el in C.chain(u, f='CUnit') for c in el)
        if not explicit and C.tag(u, 'CTactical'):
            tai = u          # the engine default: CUnit TacticalAI = ##id##
        if tai and C.tag(tai, 'CTactical') == 'CTacticalSet' and C.src(tai, 'CTactical') in [m.split('/')[-1] for m in REPO_MODS[repo]]:
            out[mod].setdefault('extend', {})[tai] = (C.src(tai, 'CTactical'), arr)
            continue
        if not explicit and not C.tag(u, 'CTactical'):
            sid = u
        elif C.tag('Tac' + u, 'CTactical'):
            sid = 'Tac' + u + 'Set'
            if tai and C.tag(tai, 'CTactical') == 'CTacticalOrder':
                arr.insert(0, tai)
            edits.append((mod, u, 'tai', sid))
        else:
            sid = 'Tac' + u
            if tai and C.tag(tai, 'CTactical') and tactical_abils(C, tai) & set(unit_abils(C, u)):
                if C.tag(tai, 'CTactical') == 'CTacticalSet':     # no nested sets: take its members
                    mem = [c.get('value') for el in C.chain(tai, f='CTactical') for c in el if c.tag == 'Array' and c.get('value')]
                    arr[0:0] = list(dict.fromkeys(mem))
                else:
                    arr.insert(0, tai)
            elif tai:
                edits.append((mod, u, 'note', 'dropped TacticalAI %s (its abilities are not on the unit)' % tai))
            edits.append((mod, u, 'tai', sid))
        out[mod]['sets'][sid] = arr
        think = e['think']
        if repo == 'tiberium':
            if think and think != 'AIThinkCNCTactical' and think not in STOCK_DATA_THINKS and not think.startswith('AIThinkNod'):
                edits.append((mod, u, 'think', 'AIThinkCNCTactical'))
            if think == 'AIThinkNodRaider':
                edits.append((mod, u, 'note', 'AIThinkNodRaider does not read data'))
        else:
            keep = think in STOCK_DATA_THINKS or think == 'AIThinkCNCTactical' or think.startswith('AIThinkNod')
            if think and not keep:
                if think in NAT and set(NAT[think]['abils']) & set(unit_abils(C, u)) - {'attack', 'move', 'stop'}:
                    edits.append((mod, u, 'note', 'stock think %s handles some abilities and does not read data: new orders need a think change' % think))
                else:
                    edits.append((mod, u, 'think', ''))
                    edits.append((mod, u, 'note', 'think %s removed (handles none of its abilities or does not exist)' % think))
    return out, edits


def xml_for(mod_out, header):
    L = ['<?xml version="1.0" encoding="utf-8"?>', '<Catalog>', '    <!-- ' + header + ' -->']
    for tid in sorted(mod_out['tf']):
        L += mod_out['tf'][tid]
    for oid in sorted(mod_out['orders']):
        L += mod_out['orders'][oid]
    for sid in sorted(mod_out['sets']):
        L.append('    <CTacticalSet id="%s">' % sid)
        for a in mod_out['sets'][sid]:
            L.append('        <Array value="%s"/>' % a)
        L.append('    </CTacticalSet>')
    L += ['</Catalog>', '']
    return '\n'.join(L)


def main():
    repo, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    C = load(repo)
    gtxt = galaxy_text(repo)
    NAT = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'native.json')))
    mods = [m.split('/')[-1] for m in REPO_MODS[repo]]
    plan = []
    for key, lst in list(C.el.items()):
        uid = key[1]
        if key[0] != 'CUnit' or lst[-1][2] not in mods:
            continue
        if not any(s in mods for _, _, s in lst):
            continue
        if is_structure(C, uid) or 'COOPCaster' in uid:
            continue
        race = C.field(uid, 'Race', f="CUnit")
        if not race or race in ('Terr', 'Prot', 'Zerg'):
            continue
        if C.field(uid, 'TacticalAIThink', f="CUnit") == 'AIThinkSCV' or C.field(uid, 'Attributes', 'Worker', f="CUnit") == '1' or C.field(uid, 'FlagArray', 'Worker', f="CUnit") == '1':
            continue
        think = C.field(uid, 'TacticalAIThink', f="CUnit") or ''
        tai = C.field(uid, 'TacticalAI', f="CUnit")
        abils = unit_abils(C, uid)
        btns = unit_buttons(C, uid)
        covered = tactical_abils(C, tai) if tai else tactical_abils(C, uid)
        entry = {'unit': uid, 'race': race, 'mod': lst[-1][2], 'think': think, 'tai': tai, 'abils': []}
        for a in abils:
            if a not in btns or not C.tag(a, 'CAbil'):
                continue
            if C.tag(a, 'CAbil') in ('CAbilStop', 'CAbilAttack', 'CAbilMove'):
                continue
            if a in covered:
                entry['abils'].append({'abil': a, 'status': 'has data'})
                continue
            if '"%s"' % a in gtxt:
                entry['abils'].append({'abil': a, 'status': 'has galaxy rule'})
                continue
            if think in NAT and a in NAT[think]['abils']:
                entry['abils'].append({'abil': a, 'status': 'has stock rule'})
                continue
            rule, why = classify(C, uid, a, None)
            entry['abils'].append({'abil': a, 'cls': C.tag(a, "CAbil"), 'status': 'new' if rule else 'left', 'rule': rule, 'why': why})
        if entry['abils']:
            plan.append(entry)
    json.dump(plan, open(outdir + '/plan.json', 'w'), indent=1)
    c = collections.Counter()
    for e in plan:
        for x in e['abils']:
            c[x['status']] += 1
            if x['status'] in ('new', 'left'):
                c[(x['status'], x['why'].split(' (')[0][:40])] += 1
    for k, v in sorted(c.items(), key=lambda kv: -kv[1]):
        print(v, k)
    armed = {x['abil'] for e in plan if has_weapon(C, e['unit']) for x in e['abils']}
    for e in plan:
        for x in e['abils']:
            if x.get('rule') and x['abil'] not in armed:
                x['rule']['unarmed'] = True
    out, edits = build(repo, plan, C, NAT)
    # units whose stock think handles none of their abilities (foreign handler): point them at the repo's think
    NAT = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'native.json')))
    done = {(x[1], x[2]) for x in edits}
    for e in plan:
        th = e['think']
        if th in NAT and th not in ('AIThinkSCV',) and (e['unit'], 'think') not in done:
            mine = set(unit_abils(C, e['unit']))
            if not (set(NAT[th]['abils']) - {'attack', 'move', 'stop'}) & mine:
                edits.append((e['mod'], e['unit'], 'think', 'AIThinkCNCTactical' if repo == 'tiberium' else ''))
                edits.append((e['mod'], e['unit'], 'note', 'foreign handler %s replaced' % th))
    json.dump({m: mo.get('extend', {}) for m, mo in out.items()}, open(outdir + '/extend.json', 'w'), indent=0)
    for mod, mo in out.items():
        if not (mo['orders'] or mo['tf'] or mo['sets']):
            continue
        open(outdir + '/' + mod + '.xml', 'w').write(xml_for(mo, 'Generated by tacgen.py (TacAI data tactics), 31.12.2026. Rules: reports/TAC_TACTICAL_2026-12-31.md'))
    json.dump(edits, open(outdir + '/edits.json', 'w'), indent=0)
    # id clashes with existing data
    for mod, mo in out.items():
        for fam_, ids in (('CTactical', list(mo['orders']) + list(mo['sets'])), ('CTargetFind', list(mo['tf']))):
            for i in ids:
                if C.tag(i, fam_):
                    print('CLASH', fam_, i, C.src(i, fam_))


if __name__ == '__main__':
    main()
