#!/usr/bin/env python3
"""Render a Russian markdown summary of a tacgen plan: tacreport.py <plan.json> <edits.json> <extend.json> <title>"""
import json, sys, collections

plan, edits, extend, title = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), json.load(open(sys.argv[3])), sys.argv[4]

KIND = {
    'enemy_single': 'Цель-враг: враг в радиусе способности с наибольшим запасом жизни, по фильтру способности, только когда юнит в бою',
    'area': 'Площадь: точка, где поиск курсора способности накрывает не меньше 2 врагов (радиус до 2.5) или 3 (больше); для союзной площади ещё и юнит в бою',
    'ally_heal': 'Лечение и ремонт: самый повреждённый союзник ниже 75% жизни в радиусе способности',
    'ally_buff': 'Усиление союзника: ближайший союзник, который в бою',
    'instant_enemies': 'Мгновенная по площади: не меньше 2–3 врагов в радиусе её поиска',
    'instant_combat': 'Мгновенная (баф, призыв, обзор): когда юнит в бою',
    'instant_heal': 'Самолечение: жизнь ниже 50%',
    'retreat': 'Отход: жизнь ниже 50% и враг ближе 8',
    'toggle_combat': 'Переключатель: включить в бою, выключить, когда в 12 нет врагов',
    'toggle_threat': 'Невидимость: включить, когда враг ближе 10, выключить, когда в 12 никого',
    'morph_deploy': 'Развёртывание: нет приказа двигаться и враг в радиусе оружия развёрнутой формы',
    'morph_undeploy': 'Свёртывание: в радиусе оружия плюс 4 нет врагов',
    'morph_cloak': 'Закапывание: закопаться, когда враг ближе 8, выкопаться, когда в 12 никого',
}
LEFT = {
    'mobility': 'перемещение в точку (прыжок, телепорт, туннель): нужна своя логика выбора точки',
    'stance or weapon choice': 'стойка, огонь по команде или выбор оружия: решение игрока',
    'two weapon modes': 'два боевых режима оружия: нужно правило под юнит',
    'switch or setting': 'выключатель, отмена или настройка (приоритет, посадка, слияние): нужно правило под юнит',
    'mode with a separate cancel': 'режим с отдельной отменой: без правила юнит остался бы неподвижным',
    'mobile mode switch': 'смена подвижных режимов: нужно правило под юнит',
    'map-wide effect': 'действует на всю карту: нужно правило под юнит',
    'morph through an effect': 'превращение через эффект: нужно правило под юнит',
    'no effect and no filters': 'нет эффекта и фильтров цели: нечего оценивать',
    'stuns the caster for 10 s': 'оглушает сам корабль на 10 с: нужно правило под юнит',
    'class CAbilMerge not handled': 'слияние двух юнитов: нужно правило под юнит',
}

new = collections.defaultdict(set)
units = set()
left = collections.defaultdict(set)
util = collections.Counter()
for e in plan:
    for x in e['abils']:
        if x['status'] == 'new':
            new[x['rule']['kind']].add(x['abil'])
            units.add(e['unit'])
        elif x['status'] == 'left':
            w = x['why']
            if w.startswith('utility') or w == 'autocast':
                left['__util__' if w != 'autocast' else '__auto__'].add(x['abil'])
                continue
            if w.startswith('transform'):
                left['transform'].add(x['abil'])
                continue
            left[w.split(' (')[0]].add(x['abil'])

nabils = len({a for v in new.values() for a in v})
L = ['# ' + title, '']
L += ['Сделано: тактика данными (CTacticalOrder, CTacticalSet, CTargetFind) для **%d** способностей на **%d** юнитах. ' % (nabils, len(units)) +
      'Файл `TacTacticalData.xml` в каждом затронутом мод-данных создан генератором `crossover-library/tools/tac/tacgen.py`; '
      'общие валидаторы `Tac*` лежат в `crossover-library/mods/TacAI.SC2Mod`. Игра, Editor и ModKit не запускались.', '']
L += ['## Правила', '', '| Правило | Способностей | Способности |', '|---|---|---|']
for k in KIND:
    if new.get(k):
        L.append('| %s | %d | %s |' % (KIND[k], len(new[k]), ', '.join('`%s`' % a for a in sorted(new[k]))))
L.append('')
tai = [x for x in edits if x[2] == 'tai']
th = [x for x in edits if x[2] == 'think']
notes = [x for x in edits if x[2] == 'note']
ext = [(k, v[1]) for d in extend.values() for k, v in d.items()]
L += ['## Изменения юнитов', '']
L.append('- Остальным юнитам набор задан по их ID: поле TacticalAI по умолчанию `##id##`, сами юниты не правились.')
if tai:
    L.append('- Явный набор `Tac<юнит>` (у юнита был свой TacticalAI): ' + ', '.join('`%s`' % x[1] for x in tai) + '.')
if ext:
    L.append('- Дополнены существующие наборы: ' + '; '.join('`%s` + %s' % (k, ', '.join('`%s`' % a for a in v)) for k, v in ext) + '.')
if th:
    L.append('- TacticalAIThink: ' + ', '.join('`%s` → %s' % (x[1], ('`%s`' % x[3]) if x[3] else 'убран') for x in th) + '.')
dropped = [x for x in notes if x[3].startswith('dropped')]
if dropped:
    L.append('- Убраны мёртвые ссылки на чужие тактики (их способностей у юнита нет): ' + ', '.join('`%s` (%s)' % (x[1], x[3].split()[2]) for x in dropped) + '.')
other = [x for x in notes if not x[3].startswith(('dropped', 'foreign', 'think '))]
for x in other:
    L.append('- `%s`: %s.' % (x[1], x[3]))
L.append('')
L += ['## Осталось без тактики', '']
for k, v in sorted(left.items(), key=lambda kv: -len(kv[1])):
    if k in ('__util__', '__auto__'):
        continue
    why = 'превращение между землёй, воздухом и водой: нужно правило под юнит' if k == 'transform' else LEFT.get(k, k)
    L.append('- %s (%d): %s.' % (why[0].upper() + why[1:], len(v), ', '.join('`%s`' % a for a in sorted(v))))
L.append('- Служебные способности (строительство, транспорт, отмена, посадка и т. п.) не трогались: %d.' % len(left['__util__']))
L.append('- С автокастом не трогались: %d.' % len(left['__auto__']))
L.append('')
print('\n'.join(L))
