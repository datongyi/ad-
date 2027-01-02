import * as React from 'react';

/**
 * BNT-30 原创极简线条刺激图（bnt-01 .. bnt-30）
 * 严格对应 packages/scale-engine 中 BNT_CARD_KEYS 的 30 个标准目标物。
 * 纯矢量、高对比、零文字标注、零外链、零版权风险，适配 Windows 11 高分屏与患者全屏展示。
 */

const STROKE = '#1D1D1F';

const baseStrokeProps = {
  fill: 'none',
  stroke: STROKE,
  strokeWidth: 3.2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export interface BntSvgMeta {
  readonly assetId: string;
  readonly index: number;
  readonly sourceNo: number;
  readonly label: string;
}

export const BNT_SVG_METAS: readonly BntSvgMeta[] = [
  { assetId: 'bnt-01', index: 1, sourceNo: 2, label: '树' },
  { assetId: 'bnt-02', index: 2, sourceNo: 3, label: '铅笔' },
  { assetId: 'bnt-03', index: 3, sourceNo: 6, label: '剪刀' },
  { assetId: 'bnt-04', index: 4, sourceNo: 8, label: '花' },
  { assetId: 'bnt-05', index: 5, sourceNo: 9, label: '锯子' },
  { assetId: 'bnt-06', index: 6, sourceNo: 12, label: '扫把' },
  { assetId: 'bnt-07', index: 7, sourceNo: 14, label: '冬菇' },
  { assetId: 'bnt-08', index: 8, sourceNo: 15, label: '衣架' },
  { assetId: 'bnt-09', index: 9, sourceNo: 16, label: '轮椅' },
  { assetId: 'bnt-10', index: 10, sourceNo: 17, label: '骆驼' },
  { assetId: 'bnt-11', index: 11, sourceNo: 21, label: '羽毛球拍' },
  { assetId: 'bnt-12', index: 12, sourceNo: 22, label: '蜗牛' },
  { assetId: 'bnt-13', index: 13, sourceNo: 24, label: '海马' },
  { assetId: 'bnt-14', index: 14, sourceNo: 25, label: '飞镖' },
  { assetId: 'bnt-15', index: 15, sourceNo: 30, label: '口琴' },
  { assetId: 'bnt-16', index: 16, sourceNo: 31, label: '犀牛' },
  { assetId: 'bnt-17', index: 17, sourceNo: 33, label: '冰屋' },
  { assetId: 'bnt-18', index: 18, sourceNo: 36, label: '仙人掌' },
  { assetId: 'bnt-19', index: 19, sourceNo: 37, label: '扶手电梯' },
  { assetId: 'bnt-20', index: 20, sourceNo: 38, label: '竖琴' },
  { assetId: 'bnt-21', index: 21, sourceNo: 42, label: '听诊器' },
  { assetId: 'bnt-22', index: 22, sourceNo: 43, label: '金字塔' },
  { assetId: 'bnt-23', index: 23, sourceNo: 46, label: '漏斗' },
  { assetId: 'bnt-24', index: 24, sourceNo: 47, label: '手风琴' },
  { assetId: 'bnt-25', index: 25, sourceNo: 50, label: '圆规' },
  { assetId: 'bnt-26', index: 26, sourceNo: 52, label: '三脚架' },
  { assetId: 'bnt-27', index: 27, sourceNo: 54, label: '钳子' },
  { assetId: 'bnt-28', index: 28, sourceNo: 57, label: '花棚' },
  { assetId: 'bnt-29', index: 29, sourceNo: 59, label: '量角器' },
  { assetId: 'bnt-30', index: 30, sourceNo: 60, label: '算盘' },
] as const;

export function renderBntDrawing(assetId: string): React.JSX.Element | null {
  switch (assetId) {
    // 1. 树
    case 'bnt-01':
      return (
        <g {...baseStrokeProps}>
          <path d="M108 198 C110 168 112 148 112 126" />
          <path d="M132 198 C130 168 128 148 128 126" />
          <path d="M92 198 L148 198" />
          <path d="M120 144 L102 128" />
          <path d="M120 138 L138 124" />
          <path d="M74 128 C52 126 44 102 58 86 C56 64 78 50 98 56 C106 38 134 38 142 56 C162 50 184 64 182 86 C196 102 188 126 166 128 Z" />
          <path d="M84 94 C94 84 112 84 120 92" strokeWidth={2.2} />
          <path d="M132 82 C144 76 158 80 164 90" strokeWidth={2.2} />
        </g>
      );

    // 2. 铅笔
    case 'bnt-02':
      return (
        <g {...baseStrokeProps}>
          <g transform="rotate(-35 120 120)">
            <rect x="44" y="102" width="128" height="36" rx="4" />
            <path d="M172 102 L206 120 L172 138" />
            <path d="M192 113 L206 120 L192 127 Z" fill={STROKE} />
            <line x1="66" y1="102" x2="66" y2="138" />
            <line x1="76" y1="102" x2="76" y2="138" />
            <line x1="76" y1="114" x2="172" y2="114" strokeWidth={2.2} />
            <line x1="76" y1="126" x2="172" y2="126" strokeWidth={2.2} />
          </g>
        </g>
      );

    // 3. 剪刀
    case 'bnt-03':
      return (
        <g {...baseStrokeProps}>
          <circle cx="68" cy="84" r="22" />
          <circle cx="68" cy="156" r="22" />
          <path d="M88 92 L196 146 L186 156 L108 118" />
          <path d="M88 148 L196 94 L186 84 L108 122" />
          <circle cx="122" cy="120" r="4" fill={STROKE} />
        </g>
      );

    // 4. 花
    case 'bnt-04':
      return (
        <g {...baseStrokeProps}>
          <circle cx="120" cy="88" r="16" />
          <ellipse cx="120" cy="54" rx="14" ry="20" />
          <ellipse cx="120" cy="122" rx="14" ry="20" />
          <ellipse cx="86" cy="88" rx="20" ry="14" />
          <ellipse cx="154" cy="88" rx="20" ry="14" />
          <ellipse cx="96" cy="64" rx="15" ry="12" transform="rotate(-45 96 64)" />
          <ellipse cx="144" cy="64" rx="15" ry="12" transform="rotate(45 144 64)" />
          <path d="M120 142 L120 202" />
          <path d="M120 176 C96 176 82 164 84 152 C100 150 114 160 120 176 Z" />
          <path d="M120 184 C144 184 158 172 156 160 C140 158 126 168 120 184 Z" />
        </g>
      );

    // 5. 锯子
    case 'bnt-05':
      return (
        <g {...baseStrokeProps}>
          <path d="M38 82 L84 82 C92 82 96 88 96 96 L96 132 C96 140 90 146 82 146 L46 146 C38 146 34 140 34 132 L34 90 C34 85 35 82 38 82 Z" />
          <rect x="48" y="96" width="28" height="36" rx="6" />
          <path d="M96 92 L206 108 L206 128 L194 122 L184 132 L174 124 L164 134 L154 126 L144 136 L134 128 L124 138 L114 130 L104 140 L96 136" />
        </g>
      );

    // 6. 扫把
    case 'bnt-06':
      return (
        <g {...baseStrokeProps}>
          <line x1="156" y1="36" x2="108" y2="128" strokeWidth={5} />
          <path d="M88 122 L126 142 L134 158 L70 126 Z" />
          <path d="M70 126 L44 176 L112 204 L134 158" />
          <line x1="68" y1="142" x2="54" y2="178" strokeWidth={2.2} />
          <line x1="84" y1="148" x2="70" y2="186" strokeWidth={2.2} />
          <line x1="100" y1="154" x2="86" y2="192" strokeWidth={2.2} />
          <line x1="116" y1="160" x2="100" y2="198" strokeWidth={2.2} />
        </g>
      );

    // 7. 冬菇 / 蘑菇
    case 'bnt-07':
      return (
        <g {...baseStrokeProps}>
          <path d="M46 122 C46 72 80 48 120 48 C160 48 194 72 194 122 C172 134 68 134 46 122 Z" />
          <path d="M56 124 C78 138 162 138 184 124" strokeWidth={2.2} />
          <path d="M102 132 C100 156 96 178 100 194 C104 202 136 202 140 194 C144 178 140 156 138 132" />
          <line x1="82" y1="127" x2="102" y2="132" strokeWidth={2} />
          <line x1="158" y1="127" x2="138" y2="132" strokeWidth={2} />
          <circle cx="92" cy="84" r="8" strokeWidth={2.2} />
          <circle cx="144" cy="80" r="10" strokeWidth={2.2} />
          <circle cx="122" cy="100" r="6" strokeWidth={2.2} />
        </g>
      );

    // 8. 衣架
    case 'bnt-08':
      return (
        <g {...baseStrokeProps}>
          <path d="M110 72 C110 56 132 54 134 68 C136 80 120 84 120 96" />
          <path d="M120 96 L36 154 C28 160 32 172 44 172 L196 172 C208 172 212 160 204 154 L120 96 Z" />
          <line x1="56" y1="162" x2="184" y2="162" strokeWidth={2.2} />
        </g>
      );

    // 9. 轮椅
    case 'bnt-09':
      return (
        <g {...baseStrokeProps}>
          <path d="M68 62 L84 62 L92 126 L154 126 L166 168 L184 168" />
          <path d="M88 98 L142 98" />
          <circle cx="102" cy="156" r="36" />
          <circle cx="102" cy="156" r="10" />
          <line x1="102" y1="120" x2="102" y2="192" strokeWidth={2} />
          <line x1="66" y1="156" x2="138" y2="156" strokeWidth={2} />
          <circle cx="168" cy="182" r="12" />
        </g>
      );

    // 10. 骆驼
    case 'bnt-10':
      return (
        <g {...baseStrokeProps}>
          <path d="M44 114 C44 104 54 98 64 100 L72 104 C74 118 76 134 86 134 C94 134 98 92 114 92 C126 92 128 112 136 112 C144 112 148 88 162 88 C178 88 186 114 186 132 L192 152" />
          <path d="M72 136 L76 196" />
          <path d="M90 144 L94 196" />
          <path d="M158 144 L154 196" />
          <path d="M174 138 L178 196" />
          <path d="M74 142 C102 152 142 152 174 142" />
          <circle cx="56" cy="107" r="2" fill={STROKE} />
        </g>
      );

    // 11. 羽毛球拍
    case 'bnt-11':
      return (
        <g {...baseStrokeProps}>
          <g transform="rotate(35 120 120)">
            <ellipse cx="120" cy="78" rx="34" ry="44" />
            <line x1="102" y1="42" x2="102" y2="114" strokeWidth={1.8} />
            <line x1="120" y1="34" x2="120" y2="122" strokeWidth={1.8} />
            <line x1="138" y1="42" x2="138" y2="114" strokeWidth={1.8} />
            <line x1="88" y1="62" x2="152" y2="62" strokeWidth={1.8} />
            <line x1="86" y1="78" x2="154" y2="78" strokeWidth={1.8} />
            <line x1="88" y1="94" x2="152" y2="94" strokeWidth={1.8} />
            <line x1="120" y1="122" x2="120" y2="168" strokeWidth={3.5} />
            <rect x="113" y="168" width="14" height="40" rx="4" />
          </g>
        </g>
      );

    // 12. 蜗牛
    case 'bnt-12':
      return (
        <g {...baseStrokeProps}>
          <path d="M44 166 C60 174 162 174 188 164 C198 158 198 144 184 142 C170 140 164 152 152 152" />
          <path d="M182 142 L196 118" />
          <path d="M174 142 L178 122" />
          <circle cx="198" cy="115" r="3" fill={STROKE} />
          <circle cx="179" cy="119" r="3" fill={STROKE} />
          <circle cx="106" cy="126" r="44" />
          <path d="M106 126 C106 116 120 116 120 128 C120 144 92 146 90 126 C88 102 128 96 134 124 C138 144 122 160 100 162" />
        </g>
      );

    // 13. 海马
    case 'bnt-13':
      return (
        <g {...baseStrokeProps}>
          <path d="M98 62 L70 68 L72 78 L98 76 C94 94 114 106 114 126 C114 148 96 164 104 184 C112 200 138 198 140 182 C142 170 128 166 124 176" />
          <path d="M98 62 C104 44 132 46 136 66 C142 84 150 104 146 128 C142 150 128 164 124 176" />
          <path d="M146 102 L166 112 L160 128 L144 124" />
          <circle cx="114" cy="64" r="3" fill={STROKE} />
          <line x1="116" y1="112" x2="142" y2="112" strokeWidth={2} />
          <line x1="114" y1="126" x2="140" y2="126" strokeWidth={2} />
          <line x1="110" y1="140" x2="134" y2="140" strokeWidth={2} />
        </g>
      );

    // 14. 飞镖
    case 'bnt-14':
      return (
        <g {...baseStrokeProps}>
          <line x1="42" y1="196" x2="188" y2="52" strokeWidth={3.5} />
          <path d="M174 66 L196 44" strokeWidth={4} />
          <path d="M116 122 L154 84 L164 94 L126 132 Z" />
          <path d="M62 176 L46 144 L78 146 L94 144" />
          <path d="M62 176 L94 192 L94 162 L94 144" />
          <line x1="130" y1="108" x2="140" y2="118" strokeWidth={2.2} />
          <line x1="142" y1="96" x2="152" y2="106" strokeWidth={2.2} />
        </g>
      );

    // 15. 口琴
    case 'bnt-15':
      return (
        <g {...baseStrokeProps}>
          <rect x="36" y="92" width="168" height="56" rx="10" />
          <rect x="48" y="108" width="144" height="24" rx="4" />
          {[62, 78, 94, 110, 126, 142, 158, 174].map((x) => (
            <line key={x} x1={x} y1="108" x2={x} y2="132" strokeWidth={2.2} />
          ))}
          <circle cx="52" cy="100" r="2.5" fill={STROKE} />
          <circle cx="188" cy="100" r="2.5" fill={STROKE} />
        </g>
      );

    // 16. 犀牛
    case 'bnt-16':
      return (
        <g {...baseStrokeProps}>
          <path d="M44 128 L34 102 L54 114 L60 100 L68 112 C86 92 146 88 176 106 C192 116 196 134 192 154" />
          <path d="M44 128 C44 146 62 152 78 148 L80 186 L98 186 L102 156 L146 156 L150 186 L168 186 L172 154 L190 154" />
          <path d="M192 126 L204 142" />
          <circle cx="64" cy="124" r="2.5" fill={STROKE} />
          <path d="M114 96 C112 116 112 136 116 154" strokeWidth={2.2} />
          <path d="M150 98 C148 118 148 136 152 154" strokeWidth={2.2} />
        </g>
      );

    // 17. 冰屋
    case 'bnt-17':
      return (
        <g {...baseStrokeProps}>
          <path d="M38 176 C38 104 74 66 120 66 C166 66 202 104 202 176 Z" />
          <path d="M94 176 L94 134 C94 118 106 110 120 110 C134 110 146 118 146 134 L146 176" />
          <path d="M56 114 L184 114" strokeWidth={2.2} />
          <path d="M44 144 L94 144" strokeWidth={2.2} />
          <path d="M146 144 L196 144" strokeWidth={2.2} />
          <path d="M72 88 L168 88" strokeWidth={2.2} />
          <line x1="120" y1="66" x2="120" y2="88" strokeWidth={2.2} />
          <line x1="92" y1="88" x2="92" y2="114" strokeWidth={2.2} />
          <line x1="148" y1="88" x2="148" y2="114" strokeWidth={2.2} />
          <line x1="72" y1="114" x2="72" y2="144" strokeWidth={2.2} />
          <line x1="168" y1="114" x2="168" y2="144" strokeWidth={2.2} />
        </g>
      );

    // 18. 仙人掌
    case 'bnt-18':
      return (
        <g {...baseStrokeProps}>
          <path d="M104 200 L104 64 C104 52 136 52 136 64 L136 200" />
          <path d="M104 136 L74 136 C64 136 60 128 60 118 L60 92 C60 82 82 82 82 92 L82 114 L104 114" />
          <path d="M136 122 L166 122 C176 122 180 114 180 104 L180 78 C180 68 158 68 158 78 L158 100 L136 100" />
          <line x1="120" y1="60" x2="120" y2="196" strokeWidth={2} />
          <line x1="72" y1="200" x2="168" y2="200" />
        </g>
      );

    // 19. 扶手电梯
    case 'bnt-19':
      return (
        <g {...baseStrokeProps}>
          <path d="M36 176 L74 176 L166 84 L204 84" strokeWidth={4} />
          <path d="M36 144 L66 144 L158 52 L204 52" />
          <path d="M36 144 C26 144 26 176 36 176" />
          <path d="M204 52 C214 52 214 84 204 84" />
          <path
            d="M76 174 L76 160 L92 160 L92 144 L108 144 L108 128 L124 128 L124 112 L140 112 L140 96 L156 96 L156 84"
            strokeWidth={2.4}
          />
          <circle cx="110" cy="76" r="8" strokeWidth={2.4} />
          <line x1="110" y1="84" x2="110" y2="114" strokeWidth={2.4} />
        </g>
      );

    // 20. 竖琴
    case 'bnt-20':
      return (
        <g {...baseStrokeProps}>
          <path d="M68 194 L68 54" strokeWidth={4} />
          <path d="M68 54 C96 42 134 78 176 68" strokeWidth={4} />
          <path d="M176 68 L94 194 L56 194" strokeWidth={4} />
          <line x1="84" y1="54" x2="84" y2="194" strokeWidth={1.8} />
          <line x1="100" y1="58" x2="100" y2="184" strokeWidth={1.8} />
          <line x1="116" y1="64" x2="116" y2="160" strokeWidth={1.8} />
          <line x1="132" y1="70" x2="132" y2="136" strokeWidth={1.8} />
          <line x1="148" y1="72" x2="148" y2="112" strokeWidth={1.8} />
        </g>
      );

    // 21. 听诊器
    case 'bnt-21':
      return (
        <g {...baseStrokeProps}>
          <circle cx="72" cy="54" r="5" fill={STROKE} />
          <circle cx="136" cy="54" r="5" fill={STROKE} />
          <path d="M72 54 C64 94 76 124 104 124 C132 124 144 94 136 54" />
          <path d="M104 124 L104 156 C104 186 154 194 166 164 L166 138" />
          <circle cx="166" cy="120" r="18" />
          <circle cx="166" cy="120" r="8" strokeWidth={2} />
        </g>
      );

    // 22. 金字塔
    case 'bnt-22':
      return (
        <g {...baseStrokeProps}>
          <polygon points="118,52 38,184 188,184" />
          <line x1="118" y1="52" x2="144" y2="184" />
          <line x1="94" y1="92" x2="152" y2="92" strokeWidth={2} />
          <line x1="74" y1="124" x2="166" y2="124" strokeWidth={2} />
          <line x1="56" y1="154" x2="178" y2="154" strokeWidth={2} />
          <path d="M168 184 L190 124 L214 184 Z" strokeWidth={2.4} />
        </g>
      );

    // 23. 漏斗
    case 'bnt-23':
      return (
        <g {...baseStrokeProps}>
          <ellipse cx="120" cy="68" rx="74" ry="18" />
          <path d="M46 68 L106 142 L106 196 L134 184 L134 142 L194 68" />
        </g>
      );

    // 24. 手风琴
    case 'bnt-24':
      return (
        <g {...baseStrokeProps}>
          <rect x="42" y="68" width="38" height="104" rx="6" />
          <rect x="160" y="68" width="38" height="104" rx="6" />
          <path d="M80 74 L94 82 L108 74 L122 82 L136 74 L150 82 L160 74" />
          <path d="M80 166 L94 158 L108 166 L122 158 L136 166 L150 158 L160 166" />
          {[94, 108, 122, 136, 150].map((x) => (
            <line key={x} x1={x} y1="78" x2={x} y2="162" strokeWidth={2.2} />
          ))}
          {[84, 100, 116, 132, 148].map((y) => (
            <line key={y} x1="42" y1={y} x2="64" y2={y} strokeWidth={2.2} />
          ))}
          <circle cx="174" cy="96" r="3" fill={STROKE} />
          <circle cx="186" cy="96" r="3" fill={STROKE} />
          <circle cx="174" cy="116" r="3" fill={STROKE} />
          <circle cx="186" cy="116" r="3" fill={STROKE} />
          <circle cx="174" cy="136" r="3" fill={STROKE} />
          <circle cx="186" cy="136" r="3" fill={STROKE} />
        </g>
      );

    // 25. 圆规
    case 'bnt-25':
      return (
        <g {...baseStrokeProps}>
          <rect x="114" y="34" width="12" height="20" rx="4" />
          <circle cx="120" cy="66" r="12" />
          <line x1="112" y1="76" x2="74" y2="196" />
          <line x1="128" y1="76" x2="164" y2="188" />
          <path d="M90 144 C110 152 130 152 150 144" strokeWidth={2.2} />
          <rect x="156" y="154" width="14" height="30" rx="2" transform="rotate(-17 163 169)" />
          <line x1="74" y1="196" x2="70" y2="208" strokeWidth={2.2} />
        </g>
      );

    // 26. 三脚架
    case 'bnt-26':
      return (
        <g {...baseStrokeProps}>
          <rect x="92" y="46" width="56" height="18" rx="4" />
          <line x1="148" y1="54" x2="176" y2="46" />
          <rect x="108" y="64" width="24" height="20" rx="3" />
          <line x1="112" y1="84" x2="54" y2="198" strokeWidth={3.8} />
          <line x1="120" y1="84" x2="120" y2="204" strokeWidth={3.8} />
          <line x1="128" y1="84" x2="186" y2="198" strokeWidth={3.8} />
          <line x1="86" y1="138" x2="154" y2="138" strokeWidth={2.2} />
        </g>
      );

    // 27. 钳子
    case 'bnt-27':
      return (
        <g {...baseStrokeProps}>
          <path d="M104 94 C98 70 104 48 118 44 L118 84" />
          <path d="M136 94 C142 70 136 48 122 44 L122 84" />
          <circle cx="120" cy="96" r="10" />
          <path d="M112 104 C92 132 82 162 84 196" strokeWidth={4} />
          <path d="M128 104 C148 132 158 162 156 196" strokeWidth={4} />
        </g>
      );

    // 28. 花棚
    case 'bnt-28':
      return (
        <g {...baseStrokeProps}>
          <line x1="56" y1="196" x2="56" y2="96" strokeWidth={4} />
          <line x1="184" y1="196" x2="184" y2="96" strokeWidth={4} />
          <path d="M56 96 C56 54 184 54 184 96" strokeWidth={4} />
          <path d="M74 196 L74 104 C74 74 166 74 166 104 L166 196" strokeWidth={2.4} />
          <line x1="56" y1="126" x2="74" y2="126" strokeWidth={2.2} />
          <line x1="56" y1="154" x2="74" y2="154" strokeWidth={2.2} />
          <line x1="56" y1="180" x2="74" y2="180" strokeWidth={2.2} />
          <line x1="166" y1="126" x2="184" y2="126" strokeWidth={2.2} />
          <line x1="166" y1="154" x2="184" y2="154" strokeWidth={2.2} />
          <line x1="166" y1="180" x2="184" y2="180" strokeWidth={2.2} />
          <circle cx="96" cy="70" r="8" strokeWidth={2} />
          <circle cx="144" cy="70" r="8" strokeWidth={2} />
          <circle cx="120" cy="60" r="9" strokeWidth={2} />
        </g>
      );

    // 29. 量角器
    case 'bnt-29':
      return (
        <g {...baseStrokeProps}>
          <path d="M36 164 A84 84 0 0 1 204 164 Z" />
          <path d="M68 164 A52 52 0 0 1 172 164 Z" strokeWidth={2.2} />
          <line x1="120" y1="80" x2="120" y2="96" strokeWidth={2.2} />
          <line x1="78" y1="92" x2="86" y2="106" strokeWidth={2.2} />
          <line x1="162" y1="92" x2="154" y2="106" strokeWidth={2.2} />
          <line x1="48" y1="122" x2="62" y2="130" strokeWidth={2.2} />
          <line x1="192" y1="122" x2="178" y2="130" strokeWidth={2.2} />
          <circle cx="120" cy="164" r="3" fill={STROKE} />
        </g>
      );

    // 30. 算盘
    case 'bnt-30':
      return (
        <g {...baseStrokeProps}>
          <rect x="36" y="64" width="168" height="112" rx="8" strokeWidth={4} />
          <line x1="36" y1="98" x2="204" y2="98" strokeWidth={3.8} />
          {[62, 86, 110, 134, 158, 182].map((x, idx) => (
            <g key={x}>
              <line x1={x} y1="64" x2={x} y2="176" strokeWidth={2} />
              <ellipse
                cx={x}
                cy={idx % 2 === 0 ? 78 : 88}
                rx="8"
                ry="5"
                fill="#FFFFFF"
                strokeWidth={2.2}
              />
              <ellipse cx={x} cy="116" rx="8" ry="5" fill="#FFFFFF" strokeWidth={2.2} />
              <ellipse cx={x} cy="130" rx="8" ry="5" fill="#FFFFFF" strokeWidth={2.2} />
              <ellipse cx={x} cy="158" rx="8" ry="5" fill="#FFFFFF" strokeWidth={2.2} />
            </g>
          ))}
        </g>
      );

    default:
      return null;
  }
}
