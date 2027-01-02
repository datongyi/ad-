import * as React from 'react';
import { cn } from '../ui/cn';
import { BNT_SVG_METAS, renderBntDrawing } from './bnt-drawings';

export interface StimulusAssetMeta {
  readonly id: string;
  readonly label: string;
  readonly category: 'bnt' | 'mmse' | 'mocab' | 'adas';
  readonly sourceNo?: number;
  readonly viewBox: string;
}

const CORE_STIMULUS_METAS: readonly StimulusAssetMeta[] = [
  {
    id: 'mmse-pentagons',
    label: 'MMSE 交叉双五边形',
    category: 'mmse',
    viewBox: '0 0 320 200',
  },
  {
    id: 'mocab-trail',
    label: 'MoCA-B 执行功能连线图',
    category: 'mocab',
    viewBox: '0 0 360 260',
  },
  {
    id: 'mocab-vis',
    label: 'MoCA-B 视知觉重叠物品图',
    category: 'mocab',
    viewBox: '0 0 360 260',
  },
  {
    id: 'mocab-animals',
    label: 'MoCA-B 四种动物命名图',
    category: 'mocab',
    viewBox: '0 0 360 260',
  },
  {
    id: 'mocab-att-white',
    label: 'MoCA-B 注意力 · 白底圆形数字',
    category: 'mocab',
    viewBox: '0 0 360 220',
  },
  {
    id: 'mocab-att-black',
    label: 'MoCA-B 注意力 · 黑底圆形与方形数字',
    category: 'mocab',
    viewBox: '0 0 380 260',
  },
  {
    id: 'adas-circle',
    label: 'ADAS-Cog Q4 圆形临摹',
    category: 'adas',
    viewBox: '0 0 240 200',
  },
  {
    id: 'adas-rectangles',
    label: 'ADAS-Cog Q4 交叉双矩形临摹',
    category: 'adas',
    viewBox: '0 0 240 200',
  },
  {
    id: 'adas-diamond',
    label: 'ADAS-Cog Q4 菱形临摹',
    category: 'adas',
    viewBox: '0 0 240 200',
  },
  {
    id: 'adas-cube',
    label: 'ADAS-Cog Q4 立方体临摹',
    category: 'adas',
    viewBox: '0 0 240 200',
  },
] as const;

export const STIMULUS_CATALOG: readonly StimulusAssetMeta[] = [
  ...BNT_SVG_METAS.map((m) => ({
    id: m.assetId,
    label: `BNT #${m.sourceNo} ${m.label}`,
    category: 'bnt' as const,
    sourceNo: m.sourceNo,
    viewBox: '0 0 240 240',
  })),
  ...CORE_STIMULUS_METAS,
];

export const STIMULUS_ASSET_IDS: readonly string[] = STIMULUS_CATALOG.map((item) => item.id);

const ASSET_ALIASES: Record<string, string> = {
  mocab_visual_overlap: 'mocab-vis',
  mocab_vis: 'mocab-vis',
  mocab_animals: 'mocab-animals',
  mocab_naming: 'mocab-animals',
  mocab_trail: 'mocab-trail',
  mocab_executive: 'mocab-trail',
  mocab_att_white: 'mocab-att-white',
  mocab_att_black: 'mocab-att-black',
  mmse_pentagons: 'mmse-pentagons',
  adas_circle: 'adas-circle',
  adas_rectangles: 'adas-rectangles',
  adas_diamond: 'adas-diamond',
  adas_cube: 'adas-cube',
};

export function normalizeStimulusId(rawId: string): string {
  const trimmed = rawId.trim().toLowerCase();
  if (ASSET_ALIASES[trimmed]) return ASSET_ALIASES[trimmed];
  const bntUnderscore = /^bnt_(\d{1,2})$/.exec(trimmed);
  if (bntUnderscore?.[1]) {
    return `bnt-${bntUnderscore[1].padStart(2, '0')}`;
  }
  return trimmed;
}

export function getStimulusMeta(rawId: string): StimulusAssetMeta | undefined {
  const id = normalizeStimulusId(rawId);
  return STIMULUS_CATALOG.find((item) => item.id === id);
}

export function hasStimulusAsset(rawId: string): boolean {
  return getStimulusMeta(rawId) !== undefined;
}

const STROKE = '#1D1D1F';
const strokeBase = {
  fill: 'none',
  stroke: STROKE,
  strokeWidth: 2.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function renderCoreStimulus(id: string): React.JSX.Element | null {
  switch (id) {
    // MMSE 交叉双五边形（重叠区形成清晰四边形/菱形）
    case 'mmse-pentagons':
      return (
        <g {...strokeBase} strokeWidth={3.4}>
          <polygon points="104,34 176,82 148,162 60,162 32,82" />
          <polygon points="216,34 288,82 260,162 172,162 144,82" />
        </g>
      );

    // MoCA-B 执行功能连线：圆形数字 1–6 与方形数字 1–6 交替连接（含起始示范箭头）
    case 'mocab-trail':
      return (
        <g {...strokeBase} strokeWidth={2.4}>
          {/* 起始 1(圆) -> 1(方) 示范虚线箭头 */}
          <line x1="68" y1="60" x2="112" y2="86" strokeDasharray="6 5" stroke="#0071E3" />
          <path d="M104 86 L114 87 L110 78" stroke="#0071E3" />

          {/* 圆形节点 1–6 */}
          {(
            [
              { x: 52, y: 52, n: '1' },
              { x: 204, y: 48, n: '2' },
              { x: 302, y: 98, n: '3' },
              { x: 224, y: 176, n: '4' },
              { x: 112, y: 214, n: '5' },
              { x: 48, y: 146, n: '6' },
            ] as const
          ).map((node) => (
            <g key={`c-${node.n}`}>
              <circle cx={node.x} cy={node.y} r="20" fill="#FFFFFF" />
              <text
                x={node.x}
                y={node.y + 6}
                textAnchor="middle"
                fill={STROKE}
                stroke="none"
                fontSize="18"
                fontWeight="600"
              >
                {node.n}
              </text>
            </g>
          ))}

          {/* 方形节点 1–6 */}
          {(
            [
              { x: 132, y: 96, n: '1' },
              { x: 286, y: 46, n: '2' },
              { x: 298, y: 186, n: '3' },
              { x: 176, y: 216, n: '4' },
              { x: 64, y: 212, n: '5' },
              { x: 124, y: 152, n: '6' },
            ] as const
          ).map((node) => (
            <g key={`s-${node.n}`}>
              <rect x={node.x - 19} y={node.y - 19} width="38" height="38" rx="4" fill="#FFFFFF" />
              <text
                x={node.x}
                y={node.y + 6}
                textAnchor="middle"
                fill={STROKE}
                stroke="none"
                fontSize="18"
                fontWeight="600"
              >
                {node.n}
              </text>
            </g>
          ))}
        </g>
      );

    // MoCA-B 视知觉重叠物品线描图（严格包含 10 种物品：剪刀、T恤、香蕉、台灯、蜡烛、手表、杯子、叶子、钥匙、勺子；零文字与数量提示）
    case 'mocab-vis':
      return (
        <g {...strokeBase} strokeWidth={2.3}>
          {/* 1. T恤（大轮廓居左中） */}
          <path d="M98 44 L132 44 C138 56 154 56 160 44 L194 44 L224 78 L204 102 L188 90 L188 194 L104 194 L104 90 L88 102 L68 78 Z" />
          {/* 2. 剪刀（斜穿左上） */}
          <circle cx="86" cy="140" r="14" />
          <circle cx="106" cy="166" r="14" />
          <path d="M98 134 L190 92" />
          <path d="M116 156 L192 108" />
          {/* 3. 香蕉（弯弧居上右） */}
          <path d="M174 36 C214 48 242 78 238 118 C222 102 204 82 174 36 Z" />
          {/* 4. 台灯（居右侧） */}
          <polygon points="222,64 290,64 306,116 206,116" />
          <line x1="256" y1="116" x2="256" y2="196" />
          <ellipse cx="256" cy="198" rx="34" ry="8" />
          {/* 5. 蜡烛（居中下方） */}
          <rect x="138" y="128" width="22" height="78" rx="3" />
          <path d="M149 128 C142 116 146 102 149 96 C152 102 156 116 149 128 Z" />
          {/* 6. 手表（斜贯中右） */}
          <rect x="206" y="128" width="16" height="92" rx="3" />
          <circle cx="214" cy="174" r="18" />
          <line x1="214" y1="174" x2="214" y2="164" />
          <line x1="214" y1="174" x2="222" y2="178" />
          {/* 7. 杯子（居左下） */}
          <path d="M58 148 L122 148 L114 218 L66 218 Z" />
          <path d="M120 164 C138 164 138 196 116 196" />
          {/* 8. 叶子（左上展开） */}
          <path d="M50 56 C86 38 124 62 128 106 C86 112 52 92 50 56 Z" />
          <line x1="50" y1="56" x2="128" y2="106" strokeWidth={1.8} />
          {/* 9. 钥匙（底部横置） */}
          <circle cx="104" cy="222" r="14" />
          <line x1="118" y1="222" x2="206" y2="222" />
          <line x1="184" y1="222" x2="184" y2="236" />
          <line x1="198" y1="222" x2="198" y2="234" />
          {/* 10. 勺子（右侧竖置） */}
          <ellipse cx="298" cy="150" rx="16" ry="24" />
          <line x1="298" y1="174" x2="298" y2="236" />
        </g>
      );

    // MoCA-B 四种动物命名图（2×2 清晰线描：斑马、孔雀、老虎、蝴蝶；零文字标注）
    case 'mocab-animals':
      return (
        <g {...strokeBase} strokeWidth={2.4}>
          {/* 分隔浅框 */}
          <line x1="180" y1="12" x2="180" y2="248" stroke="rgba(0,0,0,0.08)" strokeWidth={1.5} />
          <line x1="12" y1="130" x2="348" y2="130" stroke="rgba(0,0,0,0.08)" strokeWidth={1.5} />

          {/* 左上：斑马 */}
          <g transform="translate(18, 12)">
            <path d="M24 44 L44 30 L58 48 L112 48 C126 48 132 58 130 74 L138 86" />
            <path d="M44 48 L42 104" />
            <path d="M58 68 L62 104" />
            <path d="M108 68 L104 104" />
            <path d="M122 62 L126 104" />
            <path d="M48 70 L120 70" />
            {/* 斑马条纹 */}
            <line x1="68" y1="48" x2="64" y2="70" strokeWidth={2.2} />
            <line x1="82" y1="48" x2="78" y2="70" strokeWidth={2.2} />
            <line x1="96" y1="48" x2="92" y2="70" strokeWidth={2.2} />
            <line x1="110" y1="48" x2="108" y2="70" strokeWidth={2.2} />
            <circle cx="38" cy="40" r="2" fill={STROKE} />
          </g>

          {/* 右上：孔雀 */}
          <g transform="translate(194, 10)">
            {/* 开屏尾羽 */}
            <path d="M30 82 C16 32 52 12 74 12 C96 12 132 32 118 82" />
            {[42, 62, 86, 106].map((cx) => (
              <circle
                key={cx}
                cx={cx}
                cy={cx === 62 || cx === 86 ? 32 : 48}
                r="6"
                strokeWidth={1.8}
              />
            ))}
            {/* 身体与头冠 */}
            <ellipse cx="74" cy="78" rx="16" ry="22" fill="#FFFFFF" />
            <circle cx="74" cy="52" r="9" fill="#FFFFFF" />
            <path d="M74 43 L70 35 M74 43 L78 35" strokeWidth={1.8} />
            <line x1="68" y1="100" x2="64" y2="112" />
            <line x1="80" y1="100" x2="84" y2="112" />
          </g>

          {/* 左下：老虎 */}
          <g transform="translate(18, 142)">
            <circle cx="44" cy="46" r="18" />
            <circle cx="32" cy="30" r="6" />
            <circle cx="56" cy="30" r="6" />
            {/* 额头王字纹 */}
            <path d="M38 38 L50 38 M40 43 L48 43 M44 36 L44 45" strokeWidth={1.8} />
            <path d="M62 46 L118 44 C132 44 138 56 132 72 L144 64" />
            <path d="M58 64 L56 98 M72 68 L74 98 M108 68 L106 98 M122 64 L126 98" />
            <path d="M60 70 L122 70" />
            <line x1="80" y1="45" x2="80" y2="62" strokeWidth={2} />
            <line x1="94" y1="45" x2="94" y2="62" strokeWidth={2} />
            <line x1="108" y1="45" x2="108" y2="62" strokeWidth={2} />
          </g>

          {/* 右下：蝴蝶 */}
          <g transform="translate(196, 138)">
            <ellipse cx="74" cy="60" rx="5" ry="28" />
            <path d="M72 34 L62 18 M76 34 L86 18" strokeWidth={2} />
            <path d="M69 48 C34 18 14 44 30 64 C40 76 62 72 69 62" />
            <path d="M79 48 C114 18 134 44 118 64 C108 76 86 72 79 62" />
            <path d="M69 64 C42 74 36 102 56 98 C64 96 68 84 70 76" />
            <path d="M79 64 C106 74 112 102 92 98 C84 96 80 84 78 76" />
            <circle cx="44" cy="52" r="6" strokeWidth={1.8} />
            <circle cx="104" cy="52" r="6" strokeWidth={1.8} />
          </g>
        </g>
      );

    // MoCA-B 注意力 · 白底圆形数字（圆形数字按行读取严格对齐 182394675，混排方形与三角形干扰项）
    case 'mocab-att-white': {
      const cells: ReadonlyArray<{ shape: 'circle' | 'square' | 'triangle'; digit: string }> = [
        { shape: 'circle', digit: '1' },
        { shape: 'square', digit: '4' },
        { shape: 'circle', digit: '8' },
        { shape: 'triangle', digit: '6' },
        { shape: 'circle', digit: '2' },
        { shape: 'square', digit: '5' },
        { shape: 'triangle', digit: '7' },
        { shape: 'circle', digit: '3' },
        { shape: 'square', digit: '2' },
        { shape: 'circle', digit: '9' },
        { shape: 'triangle', digit: '1' },
        { shape: 'circle', digit: '4' },
        { shape: 'circle', digit: '6' },
        { shape: 'square', digit: '8' },
        { shape: 'triangle', digit: '3' },
        { shape: 'circle', digit: '7' },
        { shape: 'square', digit: '0' },
        { shape: 'circle', digit: '5' },
      ];
      return (
        <g {...strokeBase} strokeWidth={2.3}>
          <rect
            x="6"
            y="6"
            width="348"
            height="208"
            rx="12"
            fill="#FFFFFF"
            stroke="rgba(0,0,0,0.12)"
            strokeWidth={1.5}
          />
          {cells.map((cell, idx) => {
            const col = idx % 6;
            const row = Math.floor(idx / 6);
            const cx = 42 + col * 55;
            const cy = 48 + row * 62;
            return (
              <g key={idx}>
                {cell.shape === 'circle' ? (
                  <circle cx={cx} cy={cy} r="20" fill="#FFFFFF" />
                ) : cell.shape === 'square' ? (
                  <rect x={cx - 19} y={cy - 19} width="38" height="38" rx="3" fill="#FFFFFF" />
                ) : (
                  <polygon
                    points={`${cx},${cy - 22} ${cx + 22},${cy + 18} ${cx - 22},${cy + 18}`}
                    fill="#FFFFFF"
                  />
                )}
                <text
                  x={cx}
                  y={cell.shape === 'triangle' ? cy + 12 : cy + 7}
                  textAnchor="middle"
                  fill={STROKE}
                  stroke="none"
                  fontSize="18"
                  fontWeight="600"
                >
                  {cell.digit}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    // MoCA-B 注意力 · 黑底圆形与方形数字（按行跳过三角形，圆+方数字严格对齐 83290498151599421847）
    case 'mocab-att-black': {
      const cells: ReadonlyArray<{ shape: 'circle' | 'square' | 'triangle'; digit: string }> = [
        { shape: 'circle', digit: '8' },
        { shape: 'triangle', digit: '6' },
        { shape: 'square', digit: '3' },
        { shape: 'circle', digit: '2' },
        { shape: 'square', digit: '9' },
        { shape: 'circle', digit: '0' },
        { shape: 'triangle', digit: '3' },
        { shape: 'square', digit: '4' },
        { shape: 'circle', digit: '9' },
        { shape: 'triangle', digit: '7' },
        { shape: 'square', digit: '8' },
        { shape: 'circle', digit: '1' },
        { shape: 'square', digit: '5' },
        { shape: 'circle', digit: '1' },
        { shape: 'triangle', digit: '4' },
        { shape: 'square', digit: '5' },
        { shape: 'circle', digit: '9' },
        { shape: 'square', digit: '9' },
        { shape: 'circle', digit: '4' },
        { shape: 'triangle', digit: '2' },
        { shape: 'square', digit: '2' },
        { shape: 'circle', digit: '1' },
        { shape: 'square', digit: '8' },
        { shape: 'circle', digit: '4' },
        { shape: 'triangle', digit: '6' },
        { shape: 'square', digit: '7' },
      ];
      return (
        <g
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="6" y="6" width="368" height="248" rx="12" fill="#1D1D1F" stroke="#1D1D1F" />
          {cells.map((cell, idx) => {
            const col = idx % 7;
            const row = Math.floor(idx / 7);
            const cx = 38 + col * 50;
            const cy = 44 + row * 57;
            return (
              <g key={idx}>
                {cell.shape === 'circle' ? (
                  <circle cx={cx} cy={cy} r="18" />
                ) : cell.shape === 'square' ? (
                  <rect x={cx - 17} y={cy - 17} width="34" height="34" rx="3" />
                ) : (
                  <polygon
                    points={`${cx},${cy - 20} ${cx + 19},${cy + 16} ${cx - 19},${cy + 16}`}
                  />
                )}
                <text
                  x={cx}
                  y={cell.shape === 'triangle' ? cy + 11 : cy + 6}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  stroke="none"
                  fontSize="16"
                  fontWeight="600"
                >
                  {cell.digit}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    // ADAS-Cog Q4 几何临摹 1：圆形
    case 'adas-circle':
      return (
        <g {...strokeBase} strokeWidth={3.4}>
          <circle cx="120" cy="100" r="64" />
        </g>
      );

    // ADAS-Cog Q4 几何临摹 2：交叉双矩形
    case 'adas-rectangles':
      return (
        <g {...strokeBase} strokeWidth={3.2}>
          <rect x="44" y="64" width="124" height="68" />
          <rect x="86" y="34" width="76" height="132" />
        </g>
      );

    // ADAS-Cog Q4 几何临摹 3：菱形
    case 'adas-diamond':
      return (
        <g {...strokeBase} strokeWidth={3.4}>
          <polygon points="120,28 196,100 120,172 44,100" />
        </g>
      );

    // ADAS-Cog Q4 几何临摹 4：三维透视立方体
    case 'adas-cube':
      return (
        <g {...strokeBase} strokeWidth={3.2}>
          <rect x="52" y="68" width="96" height="96" />
          <rect x="92" y="32" width="96" height="96" />
          <line x1="52" y1="68" x2="92" y2="32" />
          <line x1="148" y1="68" x2="188" y2="32" />
          <line x1="52" y1="164" x2="92" y2="128" />
          <line x1="148" y1="164" x2="188" y2="128" />
        </g>
      );

    default:
      return null;
  }
}

export interface StimulusSvgProps {
  assetId: string;
  /** 仅医护端预览可设为 true；患者独立屏严禁传 true，绝不泄露标准答案文字 */
  showClinicianCaption?: boolean;
  className?: string;
}

/**
 * 38+ 清爽原创离线 SVG 刺激图渲染组件（医护小图预览与患者全屏大尺寸共用）
 */
export function StimulusSvg({
  assetId,
  showClinicianCaption = false,
  className,
}: StimulusSvgProps): React.JSX.Element {
  const normalized = normalizeStimulusId(assetId);
  const meta = getStimulusMeta(normalized);
  const bntNode = normalized.startsWith('bnt-') ? renderBntDrawing(normalized) : null;
  const coreNode = bntNode ?? renderCoreStimulus(normalized);

  if (!meta || !coreNode) {
    return (
      <div
        className={cn(
          'flex min-h-[160px] w-full items-center justify-center rounded-[12px] border border-dashed border-black/[0.15] bg-[#F5F5F7] p-6 text-sm text-[#6E6E73]',
          className,
        )}
      >
        暂未找到对应图示
      </div>
    );
  }

  return (
    <figure
      data-stimulus-asset={meta.id}
      className={cn('flex flex-col items-center justify-center gap-2 m-0', className)}
    >
      <svg
        viewBox={meta.viewBox}
        role="img"
        aria-label={showClinicianCaption ? meta.label : '请看图回答或临摹'}
        className="h-auto w-full max-h-[420px] select-none"
      >
        {coreNode}
      </svg>
      {showClinicianCaption ? (
        <figcaption className="text-[12px] font-medium text-[#6E6E73]">{meta.label}</figcaption>
      ) : null}
    </figure>
  );
}
