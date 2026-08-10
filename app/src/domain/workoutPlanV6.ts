import type { ExerciseDefinition, WorkoutPlan, WorkoutStep, WorkoutTemplate } from './types';

const step = (templateId: string, exerciseId: string, sets: number | '3–4', target: string): WorkoutStep => ({
  id: `${templateId}-${exerciseId}`,
  exerciseId,
  prescription: { sets, target }
});

const exercise = (
  id: string,
  name: string,
  cues: string[],
  commonMistakes: string[],
  alternativeExerciseId: string | null = null
): ExerciseDefinition => ({
  id,
  name,
  imagePath: `/exercises/${id}.webp`,
  cues,
  commonMistakes,
  alternativeExerciseId
});

const template = (
  id: string,
  title: string,
  category: WorkoutTemplate['category'],
  prescriptions: Array<[string, number | '3–4', string]>
): WorkoutTemplate => ({
  id,
  title,
  category,
  steps: prescriptions.map(([exerciseId, sets, target]) => step(id, exerciseId, sets, target))
});

export const workoutPlanV6: WorkoutPlan = {
  id: 'personal-standard-plan',
  version: '2026-08-10-v6',
  exercises: [
    exercise('foam-roll-legs', '泡沫轴腿部放松', ['缓慢滚动腿部肌群', '酸痛点减轻压力'], ['直接碾压膝关节']),
    exercise('supine-knee-bent-medicine-ball-overhead-lower', '仰卧屈膝药球过顶下放', ['腰背保持稳定', '双臂缓慢过顶'], ['下背拱起']),
    exercise('inchworm', '毛毛虫爬', ['核心收紧', '双手逐步向前'], ['腰部下沉']),
    exercise('seated-leg-extension', '坐姿腿屈伸', ['膝关节对齐器械轴心', '伸膝过程可控'], ['借惯性甩动']),
    exercise('incline-machine-chest-press', '上斜器械推胸', ['肩胛稳定', '肘部不过度外展'], ['肩膀前顶']),
    exercise('cable-front-raise', '绳索前平举', ['手臂可控抬至肩高', '肋骨保持下沉'], ['耸肩或后仰借力']),
    exercise('cable-triceps-pushdown', '绳索下压', ['上臂贴近身体', '肘部位置固定'], ['身体摇摆']),
    exercise('foam-roll-lats', '背阔肌泡沫轴放松', ['在背阔肌区域缓慢滚动', '保持自然呼吸'], ['压迫腋窝或肩关节']),
    exercise('prone-alternating-superman', '俯卧交替抬手抬腿', ['对侧手脚同步抬起', '颈部保持中立'], ['腰部猛发力']),
    exercise('band-overhead-pass-through', '弹力带过顶绕环', ['握距足够宽', '在无痛范围平稳绕环'], ['挺腰代偿']),
    exercise('machine-chest-press', '器械推胸', ['肩胛稳定贴靠', '推回过程可控'], ['重量过大缩短幅度']),
    exercise('seated-cable-row', '坐姿绳索划船', ['脊柱保持中立', '把手拉向腹部'], ['身体大幅后仰']),
    exercise('seated-barbell-shoulder-press', '坐姿杠铃推举', ['核心稳定', '杠铃平稳向上'], ['挺腰借力']),
    exercise('band-face-pull', '弹力带面拉', ['拉向眼睛高度', '肘部向外打开'], ['耸肩']),
    exercise('lat-pulldown', '高位下拉', ['肩膀远离耳朵', '把手拉向上胸'], ['身体过度后仰']),
    exercise('romanian-deadlift', '罗马尼亚硬拉', ['髋部向后移', '背部保持中立'], ['弓背或用手臂拉起重量']),
    exercise('hip-thrust', '臀推', ['脚底稳定踩地', '顶端收紧臀部'], ['腰部过度反弓']),
    exercise('dead-bug', '死虫式', ['腰背稳定贴靠', '对侧手腿缓慢伸展'], ['动作过快导致腰部抬起']),
    exercise('calf-raise', '提踵', ['脚踝稳定', '顶端短暂停顿'], ['借弹力快速弹动']),
    exercise('foam-roll-back-shoulder', '背部与肩部泡沫轴放松', ['缓慢滚动上背与肩后侧', '避开颈椎和关节'], ['直接碾压脊柱']),
    exercise('cable-upright-row', '绳索直立划船', [
      '使用轻重量，肘部不高于肩。',
      '全程保持无痛，不用耸肩或借力。',
      '出现刺痛、卡顿或不适加重时立即停止，并寻求专业评估。'
    ], ['耸肩或拉得过高']),
    exercise('dumbbell-lying-triceps-extension', '仰卧哑铃臂屈伸', ['上臂位置稳定', '肘部缓慢屈伸'], ['肘部过度外展']),
    exercise('barbell-curl', '杠铃弯举', ['肘部靠近身体', '上举和下放都可控'], ['身体摆动']),
    exercise('doorway-chest-stretch', '门框胸肌拉伸', ['肩膀保持下沉', '身体缓慢前移'], ['强行压痛']),
    exercise('lat-stretch', '背阔肌拉伸', ['髋部向后坐', '保持均匀呼吸'], ['塌腰或耸肩']),
    exercise('thoracic-rotation', '胸椎旋转', ['髋部尽量稳定', '视线跟随手部'], ['用腰部硬扭']),
    exercise('swimming', '游泳', ['保持中低强度', '疲劳时降低速度'], ['一开始速度过快']),
    exercise('easy-run', '慢跑', ['保持能说完整句子的强度', '步幅自然'], ['明显不适仍继续'])
  ],
  mainSequence: [
    template('plan-3', '计划 3：腿 + 核心 + 胸肩手臂', 'main', [
      ['foam-roll-legs', 1, '3–5 分钟'],
      ['supine-knee-bent-medicine-ball-overhead-lower', 3, '10–12 次'],
      ['inchworm', 2, '8 次'],
      ['seated-leg-extension', 3, '12–15 次'],
      ['incline-machine-chest-press', 3, '10–12 次'],
      ['cable-front-raise', 3, '12–15 次'],
      ['cable-triceps-pushdown', 3, '12–15 次']
    ]),
    template('plan-2', '计划 2：胸 + 背 + 肩', 'main', [
      ['foam-roll-lats', 1, '3–5 分钟'],
      ['prone-alternating-superman', 2, '每侧 12 次'],
      ['band-overhead-pass-through', 2, '10–15 次'],
      ['machine-chest-press', '3–4', '8–12 次'],
      ['seated-cable-row', 4, '10–12 次'],
      ['seated-barbell-shoulder-press', 3, '8–10 次'],
      ['cable-triceps-pushdown', 3, '12–15 次']
    ]),
    template('plan-4', '计划 4：背部强化 + 后链补足', 'main', [
      ['band-face-pull', 3, '12–15 次'],
      ['lat-pulldown', 4, '10–12 次'],
      ['seated-cable-row', 3, '10–12 次'],
      ['romanian-deadlift', 4, '8–10 次'],
      ['hip-thrust', 3, '12–15 次'],
      ['dead-bug', 3, '每侧 10 次'],
      ['calf-raise', 3, '15–20 次']
    ]),
    template('plan-1', '计划 1：肩部稳定 + 手臂基础', 'main', [
      ['foam-roll-back-shoulder', 1, '3–5 分钟'],
      ['band-overhead-pass-through', 2, '10–15 次'],
      ['prone-alternating-superman', 3, '每侧 12 次'],
      ['cable-upright-row', 3, '10–12 次'],
      ['dumbbell-lying-triceps-extension', 3, '10–12 次'],
      ['barbell-curl', 3, '10–12 次']
    ])
  ],
  auxiliary: [
    template('recovery', '恢复训练', 'recovery', [
      ['foam-roll-back-shoulder', 1, '3–5 分钟'],
      ['doorway-chest-stretch', 2, '每侧 30 秒'],
      ['lat-stretch', 2, '每侧 30 秒'],
      ['thoracic-rotation', 2, '每侧 8–10 次']
    ]),
    template('swimming', '游泳', 'cardio', [
      ['swimming', 1, '30–45 分钟；中低强度']
    ]),
    template('easy-run', '慢跑', 'cardio', [
      ['easy-run', 1, '30 分钟左右；以能说完整句子、但略喘的强度为准']
    ])
  ]
};
