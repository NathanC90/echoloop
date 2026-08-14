import { LESSONS } from '../lib/lessons.ts'
import { lessonCompletion, useStore } from '../lib/store.ts'
import { useCopy } from '../lib/i18n.ts'
import type { Lesson } from '../types.ts'

export default function Library() {
  const t = useCopy()
  const { imported } = useStore()

  return (
    <>
      <div className="hero">
        <h1>{t.tagline}</h1>
        <p>{t.loopSummary}</p>
      </div>

      {imported.length > 0 && (
        <>
          <h2 className="section-title">{t.import}</h2>
          <div className="cards">
            {imported.map((lesson) => (
              <LessonCard key={lesson.id} lesson={lesson} label={t.completion} />
            ))}
          </div>
        </>
      )}

      <h2 className="section-title">{t.library}</h2>
      <div className="cards">
        {LESSONS.map((lesson) => (
          <LessonCard key={lesson.id} lesson={lesson} label={t.completion} />
        ))}
      </div>
    </>
  )
}

function LessonCard({ lesson, label }: { lesson: Lesson; label: string }) {
  // Subscribe so a card's meter updates the moment a score is recorded.
  useStore()
  const pct = lessonCompletion(lesson.id, lesson.cues.length)

  return (
    <a className="card" href={`#/lesson/${encodeURIComponent(lesson.id)}`}>
      <div className="card-top">
        <span className="tag lang">{lesson.lang}</span>
        <span className="tag">{lesson.level}</span>
        {pct > 0 && (
          <span className="completion">
            {label} {pct}%
          </span>
        )}
      </div>
      <h3 lang={lesson.lang}>{lesson.title}</h3>
      <p>{lesson.blurb}</p>
      {pct > 0 && (
        <div className="meter" role="presentation">
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
    </a>
  )
}
