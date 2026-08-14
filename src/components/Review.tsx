import { LESSONS } from '../lib/lessons.ts'
import { useStore } from '../lib/store.ts'
import { useCopy } from '../lib/i18n.ts'
import { band } from '../lib/score.ts'

/**
 * Every line the learner has attempted but not yet said clearly, pooled across lessons
 * and put weakest-first. No scheduling algorithm: a plain worst-first queue is honest
 * about what it knows, and spaced repetition over a handful of sentences would be
 * ceremony rather than help.
 */
export default function Review() {
  const t = useCopy()
  const { imported, progress } = useStore()
  const all = [...imported, ...LESSONS]

  const weak = all
    .flatMap((lesson) =>
      Object.entries(progress[lesson.id]?.scores ?? {})
        .map(([cueId, score]) => ({ lesson, cue: lesson.cues.find((c) => c.id === Number(cueId)), score }))
        .filter((item) => item.cue && item.score.best < 85),
    )
    .sort((a, b) => a.score.best - b.score.best)

  return (
    <>
      <div className="hero">
        <h1>{t.reviewTitle}</h1>
        <p>{t.reviewIntro}</p>
      </div>

      {weak.length === 0 ? (
        <p className="empty">{t.reviewEmpty}</p>
      ) : (
        <div className="cards">
          {weak.map(({ lesson, cue, score }) => (
            <div className="review-item" key={`${lesson.id}:${cue!.id}`}>
              <p className="line" lang={lesson.lang}>
                {cue!.text}
              </p>
              {cue!.translation && (
                <p className="translation" lang={lesson.translationLang}>
                  {cue!.translation}
                </p>
              )}
              <div className="review-meta">
                <span className={`pill ${band(score.best)}`}>
                  {t.bestScore} {score.best}
                </span>
                <span>{t.attempts(score.attempts)}</span>
                <span>
                  {t.fromLesson}{' '}
                  <a href={`#/lesson/${encodeURIComponent(lesson.id)}`} style={{ color: 'inherit' }}>
                    {lesson.title}
                  </a>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
