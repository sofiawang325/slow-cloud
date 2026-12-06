import { useEffect, useRef, useState } from 'react'
import { endings as demoEndings, opening as demoOpening, perspectives as demoPerspectives, sample } from './content.js'

export default function App() {
  const [scene, setScene] = useState('sky')
  const [draft, setDraft] = useState('')
  const [isDemo, setIsDemo] = useState(false)
  const [view, setView] = useState(null)
  const [perspective, setPerspective] = useState(null)
  const [ending, setEnding] = useState('he')
  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const result = useRef(null)
  const example = useRef(null)
  const editor = useRef(null)
  const { perspectives, opening, endings } = { perspectives: [], opening: "", endings: [], ...analysis }
  const activeEnding = endings.find(({ id }) => id === ending)
  const hasDraft = Boolean(draft.trim())

  useEffect(() => {
    if (scene !== 'opening') return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => setScene('shore'), reduced ? 20 : 1000)
    return () => window.clearTimeout(timer)
  }, [scene])

  useEffect(() => {
    if (scene === 'shore') example.current?.focus({ preventScroll: true })
  }, [scene])

  useEffect(() => {
    if (view && hasDraft) result.current?.focus()
  }, [view, perspective, hasDraft])

  function updateDraft(value, demo = false) {
    setError('')
    setAnalysis(null)
    setView(null)
    setDraft(value)
    setIsDemo(demo)
  }

  async function openResult(nextView, source = null) {
    if (isDemo) {
      setAnalysis({ perspectives: demoPerspectives, opening: demoOpening, endings: demoEndings })
      setEnding('he')
      setPerspective(source)
      setView(nextView)
      return
    }

    setLoading(true)
    setProgress('正在准备模型…')
    setError('')
    setView(null)
    try {
      const { readDraft } = await import('./reader.js')
      const content = await readDraft(draft, setProgress, nextView, source)
      setAnalysis((previous) => ({ ...previous, ...content }))
      setPerspective(null)
      setEnding('he')
      setView(nextView)
    } catch (failure) {
      setError(failure.message || '生成失败，请重试。')
    } finally {
      setLoading(false)
    }
  }

  function showStory(source = null) {
    openResult('story', source)
  }

  return (
    <main className="experience relative min-h-svh" data-scene={scene}>
      <div className="landscape" aria-hidden="true">
        <div className="ocean"><div className="reflection" /></div>
      </div>

      {scene !== 'shore' ? (
        <section className="intro fixed inset-0 grid place-content-center px-6 text-center">
          <p className="invitation">倘若你信任我，<wbr />可以和我说说你的心事。</p>
          <button type="button" className="cloud-trigger mx-auto" disabled={scene === 'opening'} onClick={() => setScene('opening')}>
            <span className="cloud" aria-hidden="true"><i /><i /><i /></span>
            <span className="cloud-label">轻触云朵</span>
          </button>
        </section>
      ) : (
        <section className="shore relative mx-auto grid w-full max-w-xl gap-4 px-5 pb-16">
          <div className="paper rounded-3xl p-5 sm:p-7">
            <h1 ref={example} tabIndex={-1} className="font-medium">不知道怎么开口？可以从一件小事说起。</h1>
            <p className="example mt-3 text-sm leading-loose">{sample}</p>
            <button type="button" className="quiet mt-2" disabled={loading} onClick={() => { updateDraft(sample, true) }}>用这段试试</button>
          </div>
          <textarea
            ref={editor}
            readOnly={loading}
            aria-label="写下你的心事"
            placeholder="从你还记得的那一刻写起。"
            className="paper min-h-36 w-full resize-y rounded-3xl p-5 text-base leading-loose sm:p-7"
            maxLength={6000}
            value={draft}
            onChange={(event) => { updateDraft(event.target.value) }}
          />
          {hasDraft && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="pill" aria-pressed={view === 'angles'} disabled={loading} onClick={() => openResult('angles')}>换个角度看看</button>
              <button type="button" className="pill" aria-pressed={view === 'story'} disabled={loading} onClick={() => openResult('story')}>读一个可能的结局</button>
            </div>
          )}
          {hasDraft && !isDemo && <p className="text-sm">文字在当前浏览器内处理。首次生成需要下载模型。</p>}
          {loading && <p role="status" className="paper rounded-2xl p-4">{progress}</p>}
          {error && <p role="alert" className="paper rounded-2xl p-4">{error}</p>}
          {hasDraft && view && analysis && (
            <section className="paper result rounded-3xl p-5 sm:p-7" aria-labelledby="result-title">
              <button type="button" className="quiet mb-2" onClick={() => { setView(null); editor.current?.focus() }}>← 返回继续写</button>
              <h2 ref={result} tabIndex={-1} id="result-title" className="heading">{view === 'angles' ? '换个角度看看' : '读一个可能的结局'}</h2>
              {!isDemo && <p className="mt-2 text-sm">以下解读依据你写下的线索。人物心理是可能的解释。</p>}
              {view === 'angles' ? (
                <div className="mt-3 grid gap-3">
                  {perspectives.map((item) => (
                    <article className="angle rounded-2xl p-4" key={item.name}>
                      <h3 className="font-medium">{item.name}</h3>
                      {item.evidence && <blockquote className="mt-2 text-sm leading-relaxed">原文「{item.evidence.trim()}」</blockquote>}
                      <p className="mt-2 leading-loose">{item.text}</p>
                      {item.tradeoff && <p className="mt-2 leading-loose">{item.tradeoff}</p>}
                      <button type="button" className="quiet mt-2" aria-label={`从「${item.name}」视角从这里写成故事`} onClick={() => showStory(item)}>从这里写成故事</button>
                    </article>
                  ))}
                </div>
              ) : (
                <>
                  <div className="my-4 flex flex-wrap gap-2" aria-label="选择结局" role="group">
                    {endings.map((item) => <button type="button" key={item.id} className="pill" aria-pressed={ending === item.id} onClick={() => setEnding(item.id)}>{item.label}</button>)}
                  </div>
                  <article className="story grid gap-4 leading-loose" aria-live="polite">
                    <p>{opening}</p>
                    {isDemo && <p>{perspective?.turn ?? perspectives[0]?.turn}</p>}
                    <h3 className="font-medium">{activeEnding.title}</h3>
                    <p>{activeEnding.text}</p>
                  </article>
                  <p className="closing mt-6 border-t pt-4 text-sm leading-loose">谢谢你把这段故事说给我听。你可以在这里多待一会儿。</p>
                </>
              )}
            </section>
          )}
        </section>
      )}
    </main>
  )
}
