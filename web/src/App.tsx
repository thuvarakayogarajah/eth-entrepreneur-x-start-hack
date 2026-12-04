import { useState } from 'react'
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
    <div className="min-h-svh bg-muted/40">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-t-8 border-t-primary bg-card px-5 py-4">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t('app.title')}
          <small className="mt-0.5 block text-sm font-normal text-muted-foreground">{t('app.sub')}</small>
        </h1>
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label={t('app.language')}
          value={i18n.language}
          onValueChange={l => l && i18n.changeLanguage(l)}
        >
          {languages.map(l => (
            <ToggleGroupItem key={l} value={l} lang={l}>
              {l.toUpperCase()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </header>

      <div className="border-b bg-status-doc-bg px-5 py-2 text-sm text-status-doc">{t('app.demo')}</div>

      <Tabs defaultValue="counter" className="mx-auto max-w-6xl px-5 py-4">
        <div className="flex items-center gap-2">
          <TabsList>
            <TabsTrigger value="counter">{t('tabs.counter')}</TabsTrigger>
            <TabsTrigger value="booklet">{t('tabs.booklet')}</TabsTrigger>
          </TabsList>
          <Button variant="outline" size="sm" className="ml-auto" onClick={loadExample}>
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

      <footer className="mx-auto max-w-6xl px-5 pb-7 text-sm text-muted-foreground">
        {t('app.footer', { d: formatDate(REFERENCE_DATE, i18n.language), v: RULES_VERSION })}
      </footer>
    </div>
  )
}

export default App
