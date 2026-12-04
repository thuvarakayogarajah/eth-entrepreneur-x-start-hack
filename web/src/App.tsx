import { useState } from 'react'
import { BookOpenIcon, FlaskConicalIcon, LockIcon, StoreIcon, SyringeIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { BookletView, type BookletRow } from '@/components/BookletView'
import { CounterView, type CounterState } from '@/components/CounterView'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { REFERENCE_DATE } from '@/demo/engine'
import { languages } from '@/i18n'
import { formatDate } from '@/lib/messages'
import { EMPTY_PERSON, type PersonForm } from '@/lib/person'

const RULES_VERSION = 'DEMO 0.3'

const EMPTY_COUNTER: CounterState = { vaccine: 'influenza', histUnknown: false, last: '', doses: '', view: 'empty', all: {} }

function App() {
  const { t, i18n } = useTranslation()
  // Everything lives in memory only: nothing is persisted or sent anywhere.
  const [person, setPerson] = useState<PersonForm>(EMPTY_PERSON)
  const [counter, setCounter] = useState<CounterState>(EMPTY_COUNTER)
  const [rows, setRows] = useState<BookletRow[]>([])

  function loadExample() {
    setPerson({ ...EMPTY_PERSON, age: '68', canton: 'ZH' })
    setCounter({ ...EMPTY_COUNTER, vaccine: 'dtp_booster', last: '2014-05-10', doses: '3' })
    setRows([
      { id: 1, v: 'dtp_booster', d: '2014-05-10', n: 1 },
      { id: 2, v: 'tbe', d: '2019-03-02', n: 3 },
      { id: 3, v: 'influenza', d: '2025-10-20', n: 1 },
    ])
  }

  return (
    <div className="min-h-svh bg-background">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground">
            <SyringeIcon aria-hidden className="size-6" />
          </span>
          <h1 className="text-xl leading-tight font-bold">
            {t('app.title')}
            <small className="block text-sm font-normal text-muted-foreground">{t('app.sub')}</small>
          </h1>
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label={t('app.language')}
          value={i18n.language}
          onValueChange={l => l && i18n.changeLanguage(l)}
        >
          {languages.map(l => (
            <ToggleGroupItem
              key={l}
              value={l}
              lang={l}
              className="font-bold data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              {l.toUpperCase()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </header>

      <div role="note" className="flex items-start gap-2 border-b bg-status-doc-bg px-5 py-2 text-sm text-status-doc">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>{t('app.demo')}</span>
      </div>

      <Tabs defaultValue="counter" className="mx-auto max-w-6xl px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <TabsList className="h-11 p-1">
            <TabsTrigger value="counter" className="px-4 text-base font-bold">
              <StoreIcon aria-hidden />
              {t('tabs.counter')}
            </TabsTrigger>
            <TabsTrigger value="booklet" className="px-4 text-base font-bold">
              <BookOpenIcon aria-hidden />
              {t('tabs.booklet')}
            </TabsTrigger>
          </TabsList>
          <Button variant="ghost" className="ml-auto" onClick={loadExample}>
            <FlaskConicalIcon aria-hidden />
            {t('app.loadExample')}
          </Button>
        </div>
        <TabsContent value="counter" className="mt-4">
          <CounterView person={person} setPerson={setPerson} state={counter} setState={setCounter} />
        </TabsContent>
        <TabsContent value="booklet" className="mt-4">
          <BookletView person={person} setPerson={setPerson} rows={rows} setRows={setRows} />
        </TabsContent>
      </Tabs>

      <footer className="mx-auto flex max-w-6xl items-center gap-2 px-5 pb-7 text-sm text-muted-foreground">
        <LockIcon aria-hidden className="size-4 shrink-0" />
        {t('app.footer', { d: formatDate(REFERENCE_DATE, i18n.language), v: RULES_VERSION })}
      </footer>
    </div>
  )
}

export default App
