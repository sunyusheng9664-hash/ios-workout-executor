import type { ExerciseDefinition, WorkoutPlan, WorkoutStep, WorkoutTemplate } from './types';

const step = (id: string, exerciseId: string, sets: number, target: string): WorkoutStep => ({
  id,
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
  steps: WorkoutStep[]
): WorkoutTemplate => ({ id, title, category, steps });

export const workoutPlanV5: WorkoutPlan = {
  id: 'personal-standard-plan',
  version: '2026-08-06-v5',
  warmup: [
    step('warmup-foam-roll-target', 'foam-roll-target', 1, '3–5 分钟'),
    step('warmup-band-overhead-pass-through', 'band-overhead-pass-through', 2, '10–15 次'),
    step('warmup-inchworm', 'inchworm', 2, '8–10 次')
  ],
  exercises: [
    exercise('foam-roll-target', '泡沫轴放松目标区域', ['缓慢滚动目标肌群', '避开骨点和关节', '明显酸痛处减轻压力'], ['快速来回滚动、直接压关节、忍痛强压']),
    exercise('band-overhead-pass-through', '弹力带过顶绕环', ['握距足够宽', '肋骨保持下沉', '在无痛范围平稳绕过头顶'], ['耸肩、挺腰代偿、握距过窄硬拉']),
    exercise('inchworm', '毛毛虫爬', ['膝盖可微屈', '双手逐步向前', '核心收紧避免塌腰'], ['手脚跳动、腰部下沉、动作过快']),
    exercise('bodyweight-squat', '徒手深蹲', ['双脚约与肩同宽', '膝盖朝脚尖方向', '下蹲与起身保持躯干稳定'], ['膝盖内扣、脚跟离地、含胸塌腰']),
    exercise('seated-leg-extension', '坐姿腿屈伸', ['膝关节对齐器械轴心', '伸膝过程可控', '顶端不过度锁死'], ['借惯性甩动、座椅位置不合适、快速下落']),
    exercise('lunge', '箭步蹲', ['前膝朝脚尖方向', '躯干保持稳定', '后膝垂直下降'], ['前膝内扣、步幅过小、身体左右晃动']),
    exercise('medicine-ball-overhead-slam', '药球过顶下放', ['举球时核心收紧', '髋膝协同发力', '下放时保持脊柱中立'], ['只用手臂、过度反弓腰、膝盖僵直']),
    exercise('plank', '平板支撑', ['头肩髋脚跟成直线', '腹部和臀部收紧', '保持自然呼吸'], ['塌腰、抬臀过高、长时间憋气']),
    exercise('machine-chest-press', '器械推胸', ['肩胛稳定贴靠', '手腕保持中立', '推回过程可控'], ['肩膀前顶、手腕折叠、重量过大缩短幅度']),
    exercise('incline-machine-chest-press', '上斜器械推胸', ['座椅调整到上胸发力位置', '肩胛稳定', '肘部不过度外展'], ['耸肩、肩膀前顶、腰部过度拱起']),
    exercise('seated-barbell-shoulder-press', '坐姿杠铃推举', ['臀部和核心稳定', '肋骨保持下沉', '杠铃沿身体上方平稳移动'], ['挺腰借力、手腕后折、杠铃偏离身体过远']),
    exercise('cable-triceps-pushdown', '绳索下压', ['上臂贴近身体', '肘部位置固定', '底部完全伸展但不锁死'], ['身体摇摆、肘部前后移动、手腕弯曲']),
    exercise('prone-alternating-superman', '俯卧交替抬手抬腿', ['抬起幅度保持小而可控', '颈部保持中立', '对侧手脚同步抬起'], ['过度抬头、腰部猛发力、动作失去节奏']),
    exercise('doorway-chest-stretch', '门框胸肌拉伸', ['前臂稳定贴门框', '肩膀保持下沉', '身体缓慢前移至轻度拉伸'], ['肩膀耸起、强行压痛、身体旋转代偿']),
    exercise('lat-stretch', '背阔肌拉伸', ['髋部向后坐', '肋骨保持下沉', '保持均匀呼吸'], ['塌腰、耸肩、追求过大幅度']),
    exercise('thoracic-rotation', '胸椎旋转', ['髋部尽量稳定', '视线跟随手部', '在可控范围旋转'], ['用腰部硬扭、髋部随动、动作过快']),
    exercise('seated-cable-row', '坐姿绳索划船', ['脊柱保持中立', '肩膀远离耳朵', '把手拉向腹部'], ['身体大幅后仰、耸肩、手臂先于肩胛猛拉']),
    exercise('band-face-pull', '弹力带面拉', ['拉向眼睛高度', '肘部向外打开', '肩胛稳定后收'], ['拉向胸口、耸肩、腰部后仰']),
    exercise('barbell-curl', '杠铃弯举', ['肘部靠近身体', '手腕保持中立', '上举和下放都可控'], ['身体摆动、肘部前移、快速下落']),
    exercise('cable-reverse-fly', '绳索反向飞鸟', ['使用轻到中等重量', '手肘保持微屈', '肩胛控制打开与回位'], ['耸肩、直臂硬拉、身体旋转借力'], 'dumbbell-reverse-fly'),
    exercise('dumbbell-reverse-fly', '哑铃俯身反向飞鸟', ['髋部后移保持背部中立', '手肘微屈', '使用可控重量'], ['弓背、甩动哑铃、抬手超过可控范围']),
    exercise('swimming', '游泳', ['保持中低强度', '以稳定完成为准', '疲劳时降低速度'], ['一开始速度过快、憋气紧张、疲劳后动作失控']),
    exercise('easy-run', '慢跑', ['保持能说完整句子的强度', '步幅自然', '出现不适及时减速'], ['追求速度、步幅过大、明显不适仍继续'])
  ],
  mainSequence: [
    template('legs-core', '腿 + 核心', 'main', [
      step('legs-core-bodyweight-squat', 'bodyweight-squat', 4, '10–12 次'),
      step('legs-core-seated-leg-extension', 'seated-leg-extension', 3, '12–15 次'),
      step('legs-core-lunge', 'lunge', 3, '每侧 10 次'),
      step('legs-core-medicine-ball-overhead-slam', 'medicine-ball-overhead-slam', 3, '10–12 次'),
      step('legs-core-plank', 'plank', 3, '30 秒')
    ]),
    template('push', '胸 + 肩 + 三头', 'main', [
      step('push-machine-chest-press', 'machine-chest-press', 3, '8–12 次'),
      step('push-incline-machine-chest-press', 'incline-machine-chest-press', 3, '10–12 次'),
      step('push-seated-barbell-shoulder-press', 'seated-barbell-shoulder-press', 3, '8–10 次'),
      step('push-cable-triceps-pushdown', 'cable-triceps-pushdown', 3, '12–15 次')
    ]),
    template('pull-posture', '背 + 二头 + 体态改善', 'main', [
      step('pull-posture-seated-cable-row', 'seated-cable-row', 4, '10–12 次'),
      step('pull-posture-prone-alternating-superman', 'prone-alternating-superman', 3, '每侧 12 次'),
      step('pull-posture-band-face-pull', 'band-face-pull', 3, '15 次'),
      step('pull-posture-barbell-curl', 'barbell-curl', 3, '10–12 次'),
      step('pull-posture-cable-reverse-fly', 'cable-reverse-fly', 3, '12–15 次')
    ]),
    template('full-body', '全身综合训练', 'main', [
      step('full-body-machine-chest-press', 'machine-chest-press', 3, '12 次'),
      step('full-body-seated-cable-row', 'seated-cable-row', 3, '12 次'),
      step('full-body-seated-leg-extension', 'seated-leg-extension', 3, '15 次'),
      step('full-body-cable-triceps-pushdown', 'cable-triceps-pushdown', 3, '12–15 次'),
      step('full-body-barbell-curl', 'barbell-curl', 3, '12 次'),
      step('full-body-plank', 'plank', 3, '30 秒')
    ])
  ],
  auxiliary: [
    template('recovery', '恢复训练', 'recovery', [
      step('recovery-prone-alternating-superman', 'prone-alternating-superman', 3, '每侧 12 次'),
      step('recovery-doorway-chest-stretch', 'doorway-chest-stretch', 2, '每侧 30 秒'),
      step('recovery-lat-stretch', 'lat-stretch', 2, '每侧 30 秒'),
      step('recovery-thoracic-rotation', 'thoracic-rotation', 2, '每侧 8–10 次')
    ]),
    template('swimming', '游泳', 'cardio', [
      step('swimming-swimming', 'swimming', 1, '30–45 分钟；中低强度')
    ]),
    template('easy-run', '慢跑', 'cardio', [
      step('easy-run-easy-run', 'easy-run', 1, '30 分钟左右；以能说完整句子、但略喘的强度为准')
    ])
  ]
};
