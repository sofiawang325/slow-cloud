const string = { type: 'string' }

function object(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}

const ending = object({ title: string, text: string })
const analysisSchema = object({
  perspectives: { type: 'array', items: object({ name: string, evidenceIndex: { type: 'integer' }, interpretation: string, tradeoff: string }) },
})
const storySchema = object({
  opening: string,
  endings: object({ he: ending, be: ending, fate: ending }),
})
const analysisInstructions = `用中文分析用户提交的全文。先找一个让事情可以有不同解释的具体行为、措辞或选择。用两到三张卡从不同位置理解同一个细节。第一张优先回应用户明确问的事，第二张必须让读者看到一种真正不同、同样说得通的理解。可从当事人的目标、知道的信息、能控制的事情和承担的代价切入。若只有一个人，可写同一个选择的收益和代价，或短期与长期的不同影响。证据明显偏向一种解释时说明分量差异。
name 写视角或解释的短标题。interpretation 直接写这个视角得出的新判断，并说明它如何从具体线索推出来。tradeoff 写这一解释能说通什么，或哪个未知细节会改变判断，给出和 interpretation 不同的新信息。两个字段都用陈述句，避免照抄或改写用户的话、追问和泛泛安慰。不能把一方的猜测写成另一方的真实想法。evidenceIndex 指向 passages 数组中的原文证据，从 0 开始，没有合适的片段填 -1。`
const storyInstructions = `用中文把用户提交的全文改编为短篇。人物关系、困境和关键细节来自原文。若提供焦点，就让它成为共同开头中的具体动作或转折。写一个共同开头和三个虚构结局 he、be、fate。三个结局各自从同一个动作继续，使用具体场景和自然的语言，结局各一小段。`

const modelSize = import.meta.env.VITE_READER_MODEL_SIZE === '1.5B' ? '1.5B' : '3B'
let engine

async function loadEngine(onProgress) {
  if (engine) return engine
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('当前浏览器无法使用 WebGPU。请用电脑上的 Chrome 或 Edge 打开 HTTPS 网页或 localhost。')

  const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm')
  const worker = new Worker(new URL('./model.worker.js', import.meta.url), { type: 'module' })
  try {
    const precision = adapter.features.has('shader-f16') ? 'q4f16_1' : 'q4f32_1'
    const modelId = `Qwen2.5-${modelSize}-Instruct-${precision}-MLC`
    engine = await CreateWebWorkerMLCEngine(worker, modelId, {
      initProgressCallback: ({ progress }) => onProgress(`正在下载或载入 ${modelSize} 模型… ${Math.round(progress * 100)}%`),
    }, { context_window_size: 8192 })
    return engine
  } catch {
    worker.terminate()
    throw new Error('浏览器没有载入模型。请检查网络和可用内存后再试。')
  }
}

export async function readDraft(draft, onProgress, mode, source) {
  const story = mode === "story"
  const schema = story ? storySchema : analysisSchema
  const passages = draft.trim().match(/[^。！？!?；;\n]+[。！？!?；;]*|[。！？!?；;]+/g)?.map((part) => part.trim()).filter(Boolean) ?? [draft.trim()]
  const model = await loadEngine(onProgress)
  onProgress(story ? '正在根据原文写故事…' : '正在根据原文生成解析…')
  const reply = await model.chat.completions.create({
    messages: [
      { role: 'system', content: story ? storyInstructions : analysisInstructions },
      { role: 'user', content: JSON.stringify({ passages, focus: source?.name ? { name: source.name, detail: source.evidence ?? source.text } : undefined }) },
    ],
    max_tokens: story ? 1800 : 1400,
    temperature: 0.4,
    response_format: { type: 'json_object', schema: JSON.stringify(schema) },
  })
  try {
    const choice = reply.choices[0]
    if (choice.finish_reason === 'length') throw new Error('Incomplete response')
    const data = JSON.parse(choice.message.content)
    const validText = (value) => typeof value === 'string' && value.trim().length > 0
    if (story) {
      const labels = { he: 'HE', be: 'BE', fate: '命运分岔' }
      if (!validText(data.opening) ||
        !Object.keys(labels).every((id) => [data.endings?.[id]?.title, data.endings?.[id]?.text].every(validText))) {
        throw new Error('Invalid story')
      }
      return { opening: data.opening, endings: Object.entries(labels).map(([id, label]) => ({ id, label, ...data.endings[id] })) }
    }

    if (!Array.isArray(data.perspectives) || !data.perspectives.length ||
      !data.perspectives.every((card) => [card?.name, card?.interpretation, card?.tradeoff].every(validText))) {
      throw new Error('Invalid analysis')
    }
    return {
      perspectives: data.perspectives.slice(0, 3).map(({ evidenceIndex, name, interpretation, tradeoff }) => ({
        name,
        text: interpretation,
        tradeoff,
        evidence: Number.isInteger(evidenceIndex) ? passages[evidenceIndex] : undefined,
      })),
    }

  } catch {
    throw new Error('这次生成的内容不完整。你的文字已保留，可以再试一次。')
  }
}
