import { Role, StatCode, VISION_MATRIX } from '../contracts';
import { toWireView, type ProjectedView } from './projectedViews';

/** 每个 StatCode 对应的规范化协议别名集合（去除下划线并大写后比对）。 */
const STAT_ALIASES: Record<StatCode, readonly string[]> = {
  [StatCode.ACA]: ['ACA', 'ACAEXACT'],
  [StatCode.RANK]: ['RANK', 'RANKEXACT'],
  [StatCode.MOD]: ['MOD', 'MODEXACT', 'EXAMMOD'],
  [StatCode.SAN]: ['SAN', 'SANEXACT', 'CHILDSAN'],
  [StatCode.SELF]: ['SELF', 'SELFEXACT', 'CHILDSELF'],
  [StatCode.STA]: ['STA', 'STAEXACT', 'CHILDSTA'],
  [StatCode.TRUST_P]: ['TRUSTP', 'TRUSTPEXACT'],
  [StatCode.TRUST_T]: ['TRUSTT', 'TRUSTTEXACT'],
  [StatCode.TRAUMA]: ['TRAUMA', 'TRAUMAEXACT', 'TRAUMALEVEL'],
  [StatCode.FUND]: ['FUND', 'FUNDK', 'FUNDEXACT', 'FAMILYFUND', 'FAMILYFUNDK'],
  [StatCode.ANX_P]: ['ANXP', 'ANXPEXACT'],
  [StatCode.EMP_P]: ['EMPP', 'EMPPEXACT'],
  [StatCode.EXT_P]: ['EXTP', 'EXTPEXACT', 'EXTPDETAIL'],
  [StatCode.KPI_T]: ['KPIT', 'KPITEXACT'],
  [StatCode.BURNOUT_T]: ['BURNOUTT', 'BURNOUTTEXACT'],
  [StatCode.IDEAL_T]: ['IDEALT', 'IDEALTEXACT'],
  [StatCode.ATTN_T]: ['ATTNT', 'ATTNTEXACT'],
};

const FORBIDDEN_PRIVATE_KEYS: Record<Role, ReadonlySet<string>> = {
  [Role.Parent]: new Set([
    'SANEXACT',
    'STAEXACT',
    'TRUSTPEXACT',
    'TRUSTTEXACT',
    'SECRETITEMS',
    'SECRETDRAWER',
    'DIARYENTRIES',
    'TRUTHTIMELINE',
    'TRUTHTIMELINEHISTORY',
  ]),
  [Role.Child]: new Set([
    'ANXPEXACT',
    'EMPPEXACT',
    'ATTNTEXACT',
    'WECHATPRIVATEMESSAGES',
    'TRACKBMESSAGES',
    'TRUTHTIMELINE',
    'TRUTHTIMELINEHISTORY',
  ]),
  [Role.Teacher]: new Set([
    'SANEXACT',
    'STAEXACT',
    'TRUSTPEXACT',
    'TRUSTTEXACT',
    'ANXPEXACT',
    'EMPPEXACT',
    'SECRETITEMS',
    'SECRETDRAWER',
    'DIARYENTRIES',
    'TRUTHTIMELINE',
    'TRUTHTIMELINEHISTORY',
  ]),
};

function roleOf(view: ProjectedView): Role {
  if (view.role === 'Parent') {
    return Role.Parent;
  }
  if (view.role === 'Child') {
    return Role.Child;
  }
  return Role.Teacher;
}

/** 返回视图中泄露出来的黑箱指标；空数组表示通过。 */
export function findBlackboxLeaks(viewer: ProjectedView): StatCode[];
export function findBlackboxLeaks(viewer: Role, json: string): StatCode[];
export function findBlackboxLeaks(viewer: Role | ProjectedView, json?: string): StatCode[] {
  const role = typeof viewer === 'number' ? viewer : roleOf(viewer);
  const wire = typeof viewer === 'number' ? (json ?? '') : JSON.stringify(toWireView(viewer));
  if (wire.length === 0) {
    throw new Error('审计报文不能为空。');
  }
  const normalized = collectNormalizedPropertyNames(wire);
  return VISION_MATRIX.blackboxedFor(role).filter((stat) => STAT_ALIASES[stat].some((alias) => normalized.has(alias)));
}

/** 全面泄露审计：检测黑箱指标变体与跨阵营私密真值字段，返回泄露的原始字段名。 */
export function findForbiddenFieldLeaks(viewer: ProjectedView): string[];
export function findForbiddenFieldLeaks(viewer: Role, json: string): string[];
export function findForbiddenFieldLeaks(viewer: Role | ProjectedView, json?: string): string[] {
  const role = typeof viewer === 'number' ? viewer : roleOf(viewer);
  const wire = typeof viewer === 'number' ? (json ?? '') : JSON.stringify(toWireView(viewer));
  if (wire.length === 0) {
    throw new Error('审计报文不能为空。');
  }
  const rawNames = collectRawPropertyNames(wire);
  const forbidden = new Set(FORBIDDEN_PRIVATE_KEYS[role]);
  for (const stat of VISION_MATRIX.blackboxedFor(role)) {
    for (const alias of STAT_ALIASES[stat]) {
      forbidden.add(alias);
    }
  }
  return rawNames.filter((name) => forbidden.has(normalizeKey(name)));
}

function collectNormalizedPropertyNames(json: string): Set<string> {
  return new Set(collectRawPropertyNames(json).map(normalizeKey));
}

function collectRawPropertyNames(json: string): string[] {
  const names = new Set<string>();
  collectPropertyNames(JSON.parse(json) as unknown, names);
  return [...names];
}

function normalizeKey(propertyName: string): string {
  let result = '';
  for (const character of propertyName) {
    if (character === '_' || character === '-') {
      continue;
    }
    result += character.toUpperCase();
  }
  return result;
}

function collectPropertyNames(element: unknown, names: Set<string>): void {
  if (Array.isArray(element)) {
    for (const item of element) {
      collectPropertyNames(item, names);
    }
    return;
  }
  if (element !== null && typeof element === 'object') {
    for (const [key, value] of Object.entries(element as Record<string, unknown>)) {
      names.add(key);
      collectPropertyNames(value, names);
    }
  }
}
