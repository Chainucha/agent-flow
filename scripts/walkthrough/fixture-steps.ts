// Steps for the controls walkthrough against test data (see fixture-server.ts). Unlike the live
// walkthrough these press Confirm, Retry, Stop and Send: the stand-in server only records them.
import { sleep } from './browser.mjs'
import type { Recorded } from './fixture-server.ts'
import { ONE_ROW, promptActionSteps } from './prompt-action-steps.ts'
import { FIXTURE_PNG } from './fixture-data.ts'

type Browser = ReturnType<typeof import('./browser.mjs').createBrowser>
type Server = { commands: Recorded[]; refresh: () => Promise<void>; streamReply: (text: string) => void; setLive: (live: boolean) => Promise<void>; grow: (n: number) => Promise<void>; setAgentState: (id: string, state: string) => Promise<void>; starOn: () => Promise<void>; chatQuestion: () => Promise<void>; updateOn: () => Promise<void> }

/** A notification shows, and it lies on no button, tab or field. */
const TOAST_IS_CLEAR = `(() => { const box = (e) => e.getBoundingClientRect(); const toasts = T.all('.af-toast').map(box); const controls = T.all('button, input, textarea, [role=tab], [role=combobox]').filter((e) => !e.closest('.af-toast, .react-flow__node, [inert]')).map(box); return toasts.length > 0 && toasts.every((t) => controls.every((c) => c.right <= t.left || c.left >= t.right || c.bottom <= t.top || c.top >= t.bottom)) })()`
/** Straight from the page, so that every runner of these steps has it. */
const fixturePost = (b: Browser, path: string) => b.evaluate(`(fetch('/__test/${path}', { method: 'POST' }), true)`)
const openDecision = (b: Browser) => fixturePost(b, 'gate?id=g_fx&task=t_docs&question=Which%20date%20format%3F')
const ANSWERING = `T.css('.af-decision').innerText.includes('Which date format?') && document.activeElement === T.css('.af-decision textarea')`
const ANSWERED = `T.css('.af-decision').innerText.includes('Decision answered') && !T.css('.af-decision textarea') && document.activeElement === T.css('.af-decision')`
const ONE_FAILURE = `T.css('[data-row="t_tests"]').innerText.includes('Worker: tests failed') && !document.querySelector('.af-side-section [data-row="w_fail"]')`
const SAME_COUNT = `T.css('#af-section-count-attention').innerText === T.css('.af-attention-btn').innerText.match(/\\d+/)[0]`

export function fixtureSteps(b: Browser, server: Server) {
  const sent = async (kind: string, test: (c: Recorded) => boolean = () => true) => {
    await server.refresh()
    return server.commands.filter((c) => c.kind === kind && test(c))
  }
  return [
    { name: 'Dashboard loaded with test data', act: () => {}, expect: `T.css('.af-toolbar').offsetHeight <= 46 && T.all('.react-flow__node').length > 0 && T.text().includes('[Test fixture]')` },
    // The card a person has open stays when its agent goes idle under “Active”; the rest leaves. Cards
    // leaving and coming back once made the selection flip forever and crash the page.
    { name: 'Right-click an agent’s card', act: () => b.rightClick('.react-flow__node:not(.react-flow__node-project)'), expect: `T.open('menu')` },
    { name: 'All agents go idle (only the open one stays)', act: () => server.setLive(false), expect: `T.all('.react-flow__node.selected').length === 1 && T.all('.react-flow__node').filter((n) => /^Agent /.test(n.getAttribute('aria-label'))).length === 1` },
    { name: 'They start working again (no crash)', act: () => server.setLive(true), expect: `T.all('.react-flow__node').length > 0 && !!T.btn('Workflow') && (window.__afErrors || []).length === 0`, settle: 2000 },
    { name: 'Esc closes the menu and nothing else', act: () => b.key('Escape'), expect: `!T.open('menu') && T.all('.react-flow__node.selected').length === 1` },
    { name: 'Esc clears the selection', act: () => b.key('Escape'), expect: `T.all('.react-flow__node.selected').length === 0 && !T.css('.af-side.right')` },
    { name: 'All agents go idle again (canvas empties)', act: () => server.setLive(false), expect: `T.all('.react-flow__node').length === 0` },
    { name: 'And come back', act: () => server.setLive(true), expect: `T.all('.react-flow__node').length > 0` },
    // The Inspector takes a column only for a selection, and the board must not jump when it does.
    { name: 'Select a card near the left (the board keeps still)', act: () => { b.evaluate(`(window.__at = (() => { const v = T.css('.react-flow__viewport').style.transform; const c = T.all('.react-flow__node').find((n) => (n.getAttribute('aria-label') || '').startsWith('Agent Worker')); return [v, c.getAttribute('data-id')] })(), true)`); b.evaluate(`(T.css('.react-flow__node[data-id="' + window.__at[1] + '"]').focus(), true)`); b.key('Space') }, expect: `!!T.css('.af-side.right') && (() => { const c = T.css('.react-flow__node.selected').getBoundingClientRect(); const r = T.css('.af-canvas').getBoundingClientRect(); return c.left < r.right && c.right <= r.right + 1 })()`, settle: 1500 },
    { name: 'Esc gives the board its room back, unmoved', act: async () => { b.evaluate(`(window.__view = T.css('.react-flow__viewport').style.transform, true)`); b.key('Escape'); await sleep(600) }, expect: `!T.css('.af-side.right') && T.css('.react-flow__viewport').style.transform === window.__view` },
    // Left sidebar: collapse to an icon rail from its own header; a rail icon reopens on that section.
    { name: 'Collapse the sidebar («)', act: () => b.click('button', 'Collapse sidebar'), expect: `!!T.css('.af-rail') && !T.css('.af-side.left:not(.rail)') && T.css('.af-side.left.rail').getBoundingClientRect().width <= 48` },
    { name: '“/” opens it with the keyboard in the search', act: () => b.key('/'), expect: `document.activeElement === T.label('Find an agent') && !T.css('.af-rail')` },
    { name: 'Collapse it again', act: () => b.click('button', 'Collapse sidebar'), expect: `!!T.css('.af-rail')` },
    { name: 'Hover a rail icon (tooltip)', act: async () => { b.hover('button', /^Tasks, /); await sleep(700) }, expect: `T.open('tooltip') && /Tasks: \\d+/.test(T.text())` },
    { name: 'Click “Tasks” in the rail', act: () => b.click('button', /^Tasks, /), expect: `!T.css('.af-rail') && !!document.getElementById('af-section-tasks')` },
    { name: 'Open the “Projects” section (closed at first)', act: () => b.click('button', 'Expand Projects'), expect: `!!T.btn('Collapse Projects')` },
    { name: 'Reload: it is still open', act: () => b.reload(), expect: `!!T.btn('Collapse Projects') && !!T.css('.react-flow__node')`, settle: 6000 },
    { name: 'Fold “Projects” again', act: () => b.click('button', 'Collapse Projects'), expect: `!!T.btn('Expand Projects')` },
    { name: 'Widen the sidebar with the arrow keys', act: () => { b.evaluate(`(window.__left = T.css('.af-side.left').offsetWidth, T.css('[role=separator][aria-label="Sidebar width"]').focus(), true)`); b.key('ArrowRight'); b.key('ArrowRight') }, expect: `T.css('.af-side.left').offsetWidth === window.__left + 32 && document.activeElement.getAttribute('aria-valuenow') === String(window.__left + 32)` },
    { name: 'And back', act: () => { b.key('ArrowLeft'); b.key('ArrowLeft') }, expect: `T.css('.af-side.left').offsetWidth === window.__left` },
    // The agents by how they stand. "Needs you" is the toolbar's number.
    { name: 'The sidebar and the toolbar count the same', act: () => {}, expect: SAME_COUNT },
    { name: 'A row with subagents says how many where its line starts', act: () => {}, expect: `/^\\d+ subagents/.test(T.css('[data-row="w_live"] .af-list-detail').innerText) && T.css('[data-row="w_live"] .af-list-end').innerText === T.css('[data-row="w_live"] .af-list-end').innerText.match(/^\\d+m/)[0]` },
    { name: 'So does the browser tab', act: () => {}, expect: `document.title === '(' + parseInt(T.css('.af-attention-btn').innerText) + ') Agent Flow' && document.querySelector('link[rel=icon]').href.endsWith('icon-needs-you.svg')` },
    { name: 'A failed task and its worker are one item, which names the worker', act: () => {}, expect: ONE_FAILURE },
    { name: 'Open it: the task, with the worker’s card on the board', act: () => b.click('button', /^Write login tests, Worker: tests failed/), expect: `T.css('.af-side.right .af-panel-head .grow').innerText === 'Write login tests' && (() => { const c = T.node('Worker: tests').getBoundingClientRect(); const v = T.css('.af-canvas').getBoundingClientRect(); return c.left >= v.left && c.right <= v.right && c.top >= v.top && c.bottom <= v.bottom })()` },
    { name: 'A task has no card here: its worker’s is marked, and the task stays open', act: () => sleep(300), expect: `T.node('Worker: tests').closest('.react-flow__node').classList.contains('stands-for-open') && getComputedStyle(T.node('Worker: tests').closest('.react-flow__node').querySelector('.af-node')).boxShadow.includes('3px') && T.all('.react-flow__node.selected').length === 0` },
    { name: 'The clock of a worker that ended stands still', act: () => {}, expect: `T.node('Worker: tests').innerText.includes('22m 0s')` },
    { name: 'It says why it failed, once, with what to do next', act: () => {}, expect: `T.tab('Info').getAttribute('data-state') === 'active' && T.css('.af-failure').innerText.includes('has no error message') && T.css('.af-side.right').innerText.split('2 of 14 tests fail').length === 2 && T.css('.af-side.right').innerText.includes('test/login.test.ts')` },
    { name: 'Retry from there opens the form', act: async () => { b.click('button', 'Retry…'); await sleep(500) }, expect: `T.open('dialog') && T.css('[role=dialog]').innerText.includes('Write login tests')` },
    { name: 'Another agent does not get the model of the last one', act: async () => { b.click('combobox', 'Agent'); await sleep(300); b.click('option', 'Codex') }, expect: `T.css('.af-dialog [aria-label=Agent]').innerText.includes('Codex') && T.css('.af-dialog input').value === '' && T.css('.af-dialog input').placeholder === 'Default of Codex' && !document.querySelector('.af-dialog datalist').innerHTML.includes('claude') && T.css('.af-dialog [aria-label=Effort]').disabled` },
    { name: 'The agent of the last attempt gets it back', act: async () => { b.click('combobox', 'Agent'); await sleep(300); b.click('option', 'Claude') }, expect: `T.css('.af-dialog input').value === 'claude-sonnet-5-5' && document.querySelector('.af-dialog datalist').innerHTML.includes('claude-sonnet-5-5')` },
    { name: 'Close it, and read its worker’s chat', act: async () => { b.key('Escape'); await sleep(400); b.click('button', 'Read the chat') }, expect: `!T.open('dialog') && T.tab('Chat').getAttribute('data-state') === 'active'` },
    { name: 'Its Actions: add a task after it', act: async () => { b.click('tab', /^Actions/); await sleep(300); b.click('button', /^Add dependent task/); await sleep(500); b.click('textbox', 'Title'); b.type('Fix it [refuse this]'); b.click('textbox', 'Spec and acceptance criteria'); b.type('All tests pass') }, expect: `T.open('dialog') && !T.css('.af-dialog footer .primary').disabled` },
    { name: 'Orca says no: the form stays, with the reason and the text', act: () => b.click('button', 'Create task'), expect: `T.open('dialog') && T.css('.af-dialog footer').innerText.includes('Orca is busy') && T.css('.af-dialog textarea').value === 'All tests pass' && !T.css('.af-dialog footer .primary').disabled` },
    { name: 'Try again: it closes when Orca has it', act: async () => { b.evaluate(`(T.css('.af-dialog input').select(), true)`); b.type('Fix it'); await sleep(200); b.click('button', 'Create task') }, expect: `!T.open('dialog')`, check: async () => (await sent('task.create', (c) => c.params.title === 'Fix it' && c.params.spec === 'All tests pass')).length === 1 },
    { name: 'Back to the active agents', act: () => { b.click('button', 'Close inspector'); b.click('radio', 'Active') }, expect: `!T.css('.af-side.right') && !T.node('Worker: tests')` },
    { name: 'Find an agent in the sidebar', act: () => { b.click('searchbox', 'Find an agent'); b.type('docs') }, expect: `T.all('.af-side.left .af-list-row').length === 1 && T.css('.af-side.left .af-list-row').innerText.includes('Worker: docs') && T.all('.react-flow__node').length > 1` },
    { name: 'Enter opens the first match, and the search stays', act: () => b.key('Enter'), expect: `T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: docs' && T.label('Find an agent').value === 'docs' && document.activeElement === T.label('Find an agent')` },
    { name: 'Down goes to the list', act: () => b.key('ArrowDown'), expect: `document.activeElement.closest('[data-row]') !== null` },
    { name: '“/” goes back to the search; a task is found by its title, other sections leave', act: async () => { b.key('/'); await sleep(300); b.type('session') }, expect: `document.activeElement === T.label('Find an agent') && T.all('.af-side.left .af-side-section').map((e) => e.id).join() === 'af-section-working,af-section-tasks' && T.css('#af-section-tasks [data-row]').innerText.includes('Session API')` },
    { name: 'Search again for the next steps', act: async () => { b.click('button', 'Close inspector'); b.key('/'); await sleep(300); b.type('docs') }, expect: `T.label('Find an agent').value === 'docs' && !T.css('.af-side.right')` },
    { name: 'A search that finds nothing says so', act: () => b.type('zzz'), expect: `T.css('.af-side.left').innerText.includes('No agents match “docszzz”.')` },
    { name: 'Clear the search', act: () => b.click('button', 'Clear search'), expect: `T.label('Find an agent').value === '' && !!T.btn('Collapse Working')` },
    { name: 'Tab to the first row, ↓ to the next, Enter opens it', act: () => { b.click('button', 'Collapse Working'); b.click('button', 'Expand Working'); b.key('Tab'); b.key('ArrowDown'); b.key('Enter') }, expect: `document.activeElement.getAttribute('aria-current') === 'true' && (document.querySelector('.af-side.right .af-panel-head .grow') || {}).innerText === document.activeElement.querySelector('.af-list-name').innerText` },
    { name: 'Closing the inspector goes back to the row', act: () => b.click('button', 'Close inspector'), expect: `document.activeElement.classList.contains('af-list-row') && !T.css('.af-side.right')` },
    // Keyboard: arrow keys move between cards by position; focus follows (with a visible ring).
    { name: 'Press → (first card)', act: () => { b.evaluate('(document.activeElement.blur(), true)'); b.key('ArrowRight') }, expect: `(document.activeElement.getAttribute('aria-label') || '').startsWith('Lead ')` },
    { name: 'Press → (next card to the right)', act: () => b.key('ArrowRight'), expect: `(document.activeElement.getAttribute('aria-label') || '').startsWith('Team ')` },
    { name: 'Press → again (a worker)', act: () => b.key('ArrowRight'), expect: `(document.activeElement.getAttribute('aria-label') || '').startsWith('Agent Worker')` },
    // The live worker's Claude Workflow run shows as one group card with its phase counts.
    { name: 'A workflow run groups its sub-agents', act: () => {}, expect: `T.all('.react-flow__node').some((n) => n.innerText.includes('Workflow wf_fixtu') && n.innerText.includes('Review 4 · Verify 2'))` },
    { name: 'Press ↓ (the worker below)', act: () => { b.evaluate(`(window.__was = (document.activeElement.getAttribute('aria-label') || ''), true)`); b.key('ArrowDown') }, expect: `(document.activeElement.getAttribute('aria-label') || '').startsWith('Agent Worker') && (document.activeElement.getAttribute('aria-label') || '') !== window.__was && (document.querySelector('.af-side.right .af-panel-head .grow') || {}).innerText.startsWith('Worker') && document.querySelector('.af-canvas').dataset.kbd === '1'` },
    { name: 'Press ← (back toward the lead)', act: () => b.key('ArrowLeft'), expect: `(document.activeElement.getAttribute('aria-label') || '').startsWith('Team ')` },
    { name: 'Esc clears it', act: () => b.key('Escape'), expect: `!T.css('.af-side.right')` },
    { name: 'Space selects the focused card again', act: () => b.key('Space'), expect: `T.all('.react-flow__node.selected').length === 1 && T.css('.react-flow__node.selected') === document.activeElement` },
    { name: 'Esc clears it, Enter selects it too', act: () => { b.key('Escape'); b.key('Enter') }, expect: `T.all('.react-flow__node.selected').length === 1 && T.css('.react-flow__node.selected') === document.activeElement` },
    { name: 'Esc clears it once more', act: () => b.key('Escape'), expect: `T.all('.react-flow__node.selected').length === 0` },
    { name: 'All agents stop: the board says what still waits for the person', act: () => fixturePost(b, 'idle'), expect: `!T.all('.react-flow__node').length && T.css('.af-center').innerText.includes('One thing still needs you.')`, settle: 4000 },
    { name: 'Its button opens that, and the keyboard goes along', act: () => { b.evaluate(`(T.btn('Open it').focus(), true)`); b.key('Enter') }, expect: `document.activeElement === T.tab('Info') && T.css('.af-side.right .af-panel-head .grow').innerText === 'Write login tests' && T.btn('All').getAttribute('data-state') === 'on'` },
    { name: 'They work again', act: async () => { fixturePost(b, 'live'); b.click('button', 'Close inspector'); b.click('radio', 'Active') }, expect: `!!T.node('Worker: API') && !T.css('.af-side.right')`, settle: 4000 },
    { name: 'Open “needs you”', act: () => b.click('button', /needs? you$/), expect: `T.open('menu') && T.all('[role=menuitem]').length >= 2` },
    { name: 'Pick the blocked worker', act: () => b.click('menuitem', /Worker: docs/), expect: `!T.open('menu') && (document.querySelector('.af-side.right .af-panel-head .grow') || {}).innerText === 'Worker: docs'` },
    { name: 'Go on to the next one', act: () => b.click('button', /^Next that needs you: Write login tests/), expect: `T.css('.af-side.right .af-panel-head .grow').innerText === 'Write login tests' && T.tab('Info').getAttribute('data-state') === 'active'` },
    { name: 'And round again, with n', act: () => b.key('n'), expect: `T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: docs' && T.tab('Chat').getAttribute('data-state') === 'active'` },
    { name: 'Another agent has no “Next”, but n still goes to the most urgent', act: async () => { b.clickCard('Worker: API'); await sleep(300); b.evaluate(`(window.__next = T.all('.af-panel-head button').map((e) => e.innerText).join(), true)`); b.key('n') }, expect: `!window.__next.includes('Next') && T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: docs'` },
    { name: '? lists the shortcuts, and the board behind it stays as it is', act: async () => { b.evaluate(`(document.activeElement.blur(), true)`); b.key('?'); await sleep(500); b.key('2'); await sleep(400) }, expect: `T.open('dialog') && !localStorage.getItem('agent-flow:dashboard-view').includes('"mode":"workflow"') && T.css('.af-dialog').innerText.includes('Go to the next thing that needs you')` },
    { name: 'Turned off, a single key does nothing', act: async () => { b.click('switch', 'Use shortcuts of a single key'); await sleep(300); b.key('Escape'); await sleep(400); b.key('2'); b.key('n') }, expect: `!T.open('dialog') && T.btn('Hierarchy').getAttribute('data-state') === 'on' && T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: docs' && !T.css('.af-side.right').innerText.includes('Press a number') && T.label('Find an agent').placeholder === 'Find an agent'` },
    { name: 'The toolbar’s menu has the list too: turn them on again', act: async () => { b.toolbar('Keyboard shortcuts'); await sleep(500); b.click('switch', 'Use shortcuts of a single key'); await sleep(300); b.key('Escape'); await sleep(400); b.key('/') }, expect: `!T.open('dialog') && document.activeElement === T.label('Find an agent')` },
    { name: 'Esc leaves the search', act: () => b.key('Escape'), expect: `document.activeElement !== T.label('Find an agent') && !!T.css('.af-side.right')` },
    { name: 'Its Chat tab: “Needs your answer”', act: () => b.click('tab', /^Chat/), expect: `!!T.css('.af-pending') && T.css('.af-pending').innerText.includes('npm run docs:build') && T.all('.af-pending-choices button').length === 3`, settle: 2500 },
    // The numbers on the choices: one goes to its choice and leaves the board alone, and only Enter answers.
    { name: 'Press 3, then 2: the keyboard is on choice 2, nothing is answered', act: () => { b.key('3'); b.key('2') }, expect: `/^2\\s*Yes, and don/.test(document.activeElement.innerText) && T.btn('Hierarchy').getAttribute('data-state') === 'on' && !T.open('dialog') && !T.css('.af-pending').innerText.includes('(esc)')`, check: async () => (await sent('agent.answer')).length === 0 },
    { name: 'A number in the message box is only text', act: () => { b.click('textbox', /^Message /); b.key('2') }, expect: `document.activeElement.matches('.af-chat-input') && document.activeElement.value === '2'` },
    { name: 'Take it out again', act: () => b.key('Backspace'), expect: `T.css('.af-chat-input').value === ''` },
    { name: 'Press “Yes”: the notification is clear of every button', act: () => b.click('button', /^1\s*Yes$/), expect: `!!T.css('.af-pending') && ${TOAST_IS_CLEAR}`, check: async () => (await sent('agent.answer', (c) => c.params.key === '1' && c.params.fingerprint === '0123456789abcdef')).length === 1, settle: 1500 },
    { name: '“Don’t ask again” asks first, also with 2 and Enter', act: () => { b.evaluate('(document.activeElement.blur(), true)'); b.key('2'); b.key('Enter') }, expect: `T.text().includes('Allow from now on?')`, check: async () => (await sent('agent.answer', (c) => c.params.key === '2')).length === 0 },
    { name: 'Cancel it', act: () => b.click('button', 'Cancel'), expect: `!T.text().includes('Allow from now on?')`, check: async () => (await sent('agent.answer', (c) => c.params.key === '2')).length === 0 },
    // A chat session's question: shown, but Orca's plugin API cannot answer it, so the card says where to.
    { name: 'Agent asks a chat question (read-only)', act: () => server.chatQuestion(), expect: `T.text().includes('Which database?') && T.text().includes('SQLite') && T.css('.af-pending-note').innerText.includes('Answer it in the chat in Orca') && !T.css('.af-pending-choices')`, settle: 4500 },
    { name: 'Inspector: Log tab', act: () => b.click('tab', /^Log/), expect: `T.tab('Log').getAttribute('data-state') === 'active'` },
    { name: 'Inspector: Git tab', act: () => b.click('tab', /^Git/), expect: `T.tab('Git').getAttribute('data-state') === 'active'`, settle: 1500 },
    { name: 'Inspector: Actions tab', act: () => b.click('tab', /^Actions/), expect: `T.tab('Actions').getAttribute('data-state') === 'active' && T.text().includes('Stop worker')` },
    { name: 'The open card keeps the colour of its state', act: () => {}, expect: `(() => { const card = T.css('.react-flow__node.selected .af-node'); const open = getComputedStyle(card).borderTopColor; card.parentElement.classList.remove('selected'); card.style.transition = 'none'; const closed = getComputedStyle(card).borderTopColor; card.parentElement.classList.add('selected'); card.style.transition = ''; return card.dataset.status === 'blocked' && open === closed })()` },
    { name: 'Inspector: Info tab', act: () => b.click('tab', /^Info/), expect: `T.tab('Info').getAttribute('data-state') === 'active'` },
    { name: 'Info starts with the state and the task; ids are folded', act: () => {}, expect: `/^Status\\s+Needs you for \\d+m \\d+s live\\s+Task\\s+Update docs/.test(T.css('.af-side.right .af-kv').innerText) && !T.css('.af-more-facts').open && !T.css('.af-side.right .af-kv').innerText.includes('Dispatch')` },
    { name: 'Unfold them: what Orca does not report is one line, not a row each', act: () => b.evaluate(`(T.css('.af-more-facts summary').click(), true)`), expect: `T.css('.af-more-facts').open && T.css('.af-more-facts .af-kv').innerText.includes('Dispatch') && T.css('.af-unreported').innerText === 'Not available from Orca: effort, messages, worktree, session.' && !T.css('.af-side.right .af-kv').innerText.includes('Not available') && T.css('.af-side.right .af-kv').innerText.includes('Needs you')` },
    { name: 'Close the inspector', act: () => b.click('button', 'Close inspector'), expect: `!T.css('.af-side.right')` },
    // A decision, with the keyboard alone: it opens on its question, with the answer field ready.
    { name: 'A decision opens (announced, and counted)', act: () => openDecision(b), expect: `(document.querySelector('.af-sr-only[role=alert]') || {}).textContent === 'Decision needed: Which date format?' && ${SAME_COUNT}`, settle: 4000 },
    { name: 'Open “needs you” with the keyboard', act: () => { b.evaluate(`(T.css('.af-attention-btn').focus(), true)`); b.key('Enter') }, expect: `T.open('menu') && T.menuText('Which date format?').innerText.includes('Update docs')` },
    { name: 'Pick the decision: its question, ready to answer', act: () => { b.key('ArrowDown'); b.key('Enter') }, expect: `!T.open('menu') && ${ANSWERING} && T.css('.af-side.right .af-panel-head .grow').innerText === 'Update docs'` },
    { name: 'Look at the worker’s chat, then pick it again', act: async () => { b.type('[Test fixture] '); b.click('tab', /^Chat/); await sleep(300); b.click('button', /needs? you$/); await sleep(300); b.click('menuitem', /Which date format/) }, expect: `!T.open('menu') && ${ANSWERING} && document.activeElement.value === '[Test fixture] '` },
    { name: 'Type the answer, Tab, Enter: it is sent, and the keyboard stays there', act: () => { b.type('ISO 8601'); b.key('Tab'); b.key('Enter') }, expect: `${ANSWERED} && T.css('.af-decision').innerText.includes('ISO 8601')`, check: async () => (await sent('gate.resolve', (c) => c.params.gateId === 'g_fx' && c.params.runId === 'run_fx' && c.params.resolution === '[Test fixture] ISO 8601')).length === 1 },
    { name: 'It has left “needs you”, in both places', act: () => sleep(1500), expect: `!document.querySelector('[data-row="gate:g_fx"]') && ${SAME_COUNT} && ${ANSWERED} && !T.css('.af-pending-note')` },
    { name: 'A decision with no known task says why it has no answer field', act: async () => { fixturePost(b, 'gate?id=g_lost&question=Ship%20it%3F'); await sleep(500); b.click('button', /^Decision, Decision: Ship it/) }, expect: `T.css('.af-decision').innerText.includes('does not know which task') && !T.css('.af-decision textarea') && document.activeElement === T.css('.af-decision')` },
    { name: 'Answered in the coordinator: it says so', act: () => fixturePost(b, 'gate?id=g_lost&answer=Yes'), expect: `T.css('.af-decision').innerText.includes('Decision answered') && T.css('.af-decision').innerText.includes('Yes')` },
    { name: 'A view-only browser says where to answer', act: async () => { fixturePost(b, 'controls'); fixturePost(b, 'gate?id=g_fx'); await sleep(500); b.click('button', /^Update docs, Decision: Which date/) }, expect: `T.css('.af-decision').innerText.includes('use the Agent Flow panel in Orca') && !T.css('.af-decision textarea')` },
    { name: 'With controls again, in Workflow: the decision’s own card', act: async () => { fixturePost(b, 'controls?on=1'); b.click('radio', 'Workflow'); await sleep(500); b.click('button', /^Update docs, Decision: Which date/) }, expect: `${ANSWERING} && T.css('.react-flow__node.selected').dataset.id === 'gate:g_fx' && T.css('[data-id="gate:g_fx"]').innerText.includes('Decision needed') && T.node('Update docs').innerText.includes('Needs you')` },
    { name: 'Round with n, and past the decision: no n lands in its answer', act: async () => { b.evaluate(`(document.activeElement.blur(), true)`); for (let i = 0; i < 6; i++) { b.key('n'); await sleep(500); if (i && (await b.evaluate(`!!T.css('.af-decision')`))) break } b.evaluate(`(window.__on = document.activeElement === T.css('.af-decision'), true)`); b.key('n') }, expect: `window.__on && !T.css('.af-decision') && !!T.css('.af-side.right .af-panel-head')` },
    { name: 'Its answer field is still empty', act: async () => { b.click('button', /^Update docs, Decision: Which date/) }, expect: `${ANSWERING} && T.css('.af-decision textarea').value === ''` },
    { name: 'Its card leaves with the answer, the inspector stays', act: () => fixturePost(b, 'gate?id=g_fx&answer=ISO'), expect: `!document.querySelector('[data-id="gate:g_fx"]') && ${ANSWERED}` },
    { name: 'Close it: the keyboard is in the list', act: () => { b.click('radio', 'Hierarchy'); b.click('button', 'Close inspector') }, expect: `!T.css('.af-side.right') && !!document.activeElement.closest('.af-side-section')` },
    { name: 'Open the run dropdown', act: () => b.click('combobox', 'Orchestration run'), expect: `T.open('listbox') && T.text().includes('done')` },
    { name: 'Pick the test run (totals appear)', act: () => b.click('option', /Build the login page/), expect: `!T.open('listbox') && !!T.css('.af-run-summary') && T.css('.af-run-summary').innerText.includes('1/4')` },
    { name: 'The sidebar names the run it is narrowed to', act: () => {}, expect: `T.css('.af-side.left .af-side-filter').innerText.includes('Build the login page')` },
    { name: 'Hover the run totals (details)', act: async () => { b.hover('generic', /^Run progress/); await sleep(700) }, expect: `T.open('tooltip') && T.text().includes('tasks done') && T.text().includes('Tokens')` },
    { name: 'Show all agents', act: () => b.click('radio', 'All'), expect: `T.btn('All').getAttribute('data-state') === 'on'` },
    { name: 'Open one agent', act: () => b.clickCard('Worker: API'), expect: `T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: API'` },
    { name: 'Open a task, which has no card, then click a card: the card opens', act: async () => { b.click('button', /^Write login tests, Worker: tests failed/); await sleep(800); b.clickCard('Worker: API') }, expect: `T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: API' && T.all('.react-flow__node.selected').length === 1 && !T.css('.af-selection-bar')` },
    { name: 'Its Log: one list, in plain words', act: () => b.click('tab', /^Log/), expect: `(() => { const t = T.css('.af-agent-log').innerText; return t.indexOf('Using Bash') < t.indexOf('Question, to Lead') && t.indexOf('Question, to Lead') < t.indexOf('Used Read') && !t.includes('→') && !t.includes('signs everyone out') })()` },
    { name: 'A message there opens on a click', act: () => b.evaluate(`(T.css('.af-agent-log summary').click(), true)`), expect: `T.css('.af-agent-log').innerText.includes('signs everyone out')` },
    { name: 'Ctrl+A while reading in the Inspector leaves the board alone', act: async () => { b.click('tab', /^Log/); b.key('Control+a'); await sleep(300) }, expect: `T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: API' && !T.css('.af-selection-bar')` },
    { name: 'Ctrl+A selects every card (batch bar), and closes that one', act: () => { b.evaluate(`(document.activeElement.blur(), true)`); b.key('Control+a') }, expect: `!T.css('.af-side.right') && T.all('.react-flow__node.selected').length > 2 && !!T.css('.af-selection-bar') && /\\d+ selected/.test(T.css('.af-selection-bar').innerText)` },
    { name: 'Open an agent from the list: only that one is selected', act: () => b.click('button', /^Worker: docs/), expect: `!T.css('.af-selection-bar') && T.all('.react-flow__node.selected').length === 1 && T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: docs'` },
    { name: 'Select every card, then click one: it opens', act: async () => { b.evaluate(`(document.activeElement.blur(), true)`); b.key('Control+a'); await sleep(400); b.clickCard('Worker: API') }, expect: `!T.css('.af-selection-bar') && T.all('.react-flow__node.selected').length === 1 && T.css('.af-side.right .af-panel-head .grow').innerText === 'Worker: API'` },
    { name: 'Select every card again', act: () => { b.evaluate(`(document.activeElement.blur(), true)`); b.key('Control+a') }, expect: `!!T.css('.af-selection-bar') && !T.css('.af-side.right')` },
    { name: 'Click “Retry tasks”', act: () => b.click('button', /^Retry tasks \(\d+\)$/), expect: `T.open('dialog') && T.text().includes('Retry 2 tasks?') && T.css('[role=dialog]').innerText.includes('Write login tests') && T.css('[role=dialog]').innerText.includes('Update docs')` },
    { name: 'Confirm the retry', act: () => b.click('button', /^Retry \d+$/), expect: `!T.open('dialog')`, check: async () => (await sent('task.retry', (c) => c.confirmed)).map((c) => c.params.taskId).sort().join() === 't_docs,t_tests' },
    { name: 'Click “Stop workers”', act: () => b.click('button', /^Stop workers \(\d+\)$/), expect: `T.open('dialog') && T.text().includes('Stop 2 workers?') && T.css('[role=dialog]').innerText.includes('“Worker: API”')` },
    { name: 'Confirm the stop', act: () => b.click('button', 'Stop 2'), expect: `!T.open('dialog')`, check: async () => (await sent('agent.stop', (c) => c.confirmed && ['w_live', 'w_block'].includes(String(c.params.agentId)))).length === 2 },
    { name: 'Select every task: “Cancel tasks” says what it cancels', act: () => { b.key('Escape'); b.key('2'); b.key('Control+a') }, expect: `T.all('.af-selection-bar button').some((e) => /^Cancel tasks\\s*3$/.test(e.innerText))` },
    { name: 'Click it: the other button is not “Cancel” too', act: () => b.click('button', 'Cancel tasks (3)'), expect: `T.open('dialog') && !!T.btn('Cancel 3 tasks') && !T.btn('Cancel') && T.css('[role=dialog]').innerText.includes('“Session API”')` },
    { name: 'Go back: nothing is cancelled', act: () => b.click('button', 'Go back'), expect: `!T.open('dialog') && !!T.css('.af-selection-bar')`, check: async () => (await sent('task.cancel')).length === 0 },
    { name: 'Esc clears the selection', act: () => { b.key('1'); b.key('Escape') }, expect: `!T.css('.af-selection-bar') && T.btn('Hierarchy').getAttribute('data-state') === 'on'` },
    { name: 'Click the live worker’s card', act: () => b.clickCard('Worker: API'), expect: `!!T.tab('Chat')` },
    { name: 'Open its Chat tab', act: () => b.click('tab', /^Chat/), expect: `T.text().includes('Adding POST /session next')`, settle: 3000 },
    { name: 'Images in the chat show (tool result)', act: () => {}, expect: `T.all('.af-chat-row.assistant .af-chat-image img').some((img) => img.complete && img.naturalWidth > 0)`, settle: 3000 },
    { name: 'Images you attached show', act: () => {}, expect: `T.all('.af-chat-row.user .af-chat-image img').some((img) => img.complete && img.naturalWidth > 0)`, settle: 3000 },
    { name: 'A new reply streams in (pushed, no polling)', act: () => server.streamReply('[Test fixture] Session API done, tests pass.'), expect: `T.text().includes('Session API done, tests pass')`, settle: 2500 },
    { name: 'Open “Find in output”', act: () => b.click('button', 'Find in output'), expect: `!!T.label('Find in output') && T.label('Find in output').tagName === 'INPUT'` },
    { name: 'Type “login” (matches highlighted)', act: () => b.type('login'), expect: `/\\d+ match/.test(T.text()) && /of \\d+ messages/.test(T.text())` },
    { name: 'Esc closes find', act: () => b.key('Escape'), expect: `!T.text().match(/\\d+ match/)` },
    {
      name: 'Type a message and press Send',
      act: async () => {
        b.click('textbox', /message|prompt|Send/i)
        b.type('[Test fixture] please add rate limiting')
        await sleep(200)
        b.click('button', /^Send/)
      },
      check: async () => (await sent('agent.prompt', (c) => String(c.params.text).includes('rate limiting'))).length === 1,
      settle: 3000
    },
    // Images in the message box. Orca's browser CLI cannot paste files, so the page gets a real paste
    // event carrying a PNG file (the same event a Ctrl+V with an image produces).
    {
      name: 'Paste an image into the message box',
      act: () =>
        b.evaluate(`(() => { const bin = atob(${JSON.stringify(FIXTURE_PNG)}); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); const file = new File([bytes], 'screenshot.png', { type: 'image/png' }); const dt = new DataTransfer(); dt.items.add(file); document.querySelector('.af-chat-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true })()`),
      expect: `!!T.css('.af-chat-attachment.ready img') && T.css('.af-chat-attachment img').naturalWidth > 0`,
      settle: 3000
    },
    {
      name: 'Paste a big screenshot-sized image (2.4 MB)',
      act: () =>
        b.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 900; const g = c.getContext('2d'); const img = g.createImageData(900, 900); for (let i = 0; i < img.data.length; i++) img.data[i] = (i % 4 === 3) ? 255 : (Math.random() * 256) | 0; g.putImageData(img, 0, 0); c.toBlob((blob) => { const dt = new DataTransfer(); dt.items.add(new File([blob], 'big.png', { type: 'image/png' })); document.querySelector('.af-chat-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) }, 'image/png'); return true })()`),
      expect: `T.all('.af-chat-attachment.ready').length === 2 && !T.css('.af-chat-attachment.error')`,
      settle: 20000
    },
    { name: 'Type a caption and look at another tab first', act: async () => { b.click('textbox', /^Message /); b.type('[Test fixture] what is wrong'); await sleep(200); b.click('tab', /^Info/) }, expect: `!T.css('.af-chat-input')` },
    { name: 'And at another agent: its message box is empty', act: async () => { b.click('button', /^Worker: docs/); await sleep(500); b.click('tab', /^Chat/) }, expect: `!!T.css('.af-chat-input') && T.css('.af-chat-input').value === '' && !T.css('.af-chat-attachment')`, settle: 3000 },
    { name: 'Back again: the caption and both images are still there', act: async () => { b.clickCard('Worker: API'); await sleep(500); b.click('tab', /^Chat/) }, expect: `T.css('.af-chat-input').value === '[Test fixture] what is wrong' && T.all('.af-chat-attachment.ready img').length === 2 && T.all('.af-chat-attachment img').every((img) => img.naturalWidth > 0)`, settle: 3000 },
    { name: 'Finish it and send with the images', act: async () => { b.click('textbox', /^Message /); b.key('End'); b.type(' here?'); await sleep(200); b.click('button', 'Send message') }, expect: `!T.css('.af-chat-attachment')`, check: async () => (await sent('agent.attach', (c) => c.params.done === true)).length >= 1 && (await sent('agent.prompt', (c) => Array.isArray(c.params.attachments) && c.params.attachments.length === 2 && String(c.params.text).includes('what is wrong'))).length === 1, settle: 3000 },
    ...promptActionSteps(b, sent),
    { name: 'Orca stops answering: a short break is not mentioned', act: async () => { fixturePost(b, 'outage?ms=12000'); await sleep(1500) }, expect: `!T.css('.af-lost') && T.css('.af-conn').innerText === 'Not connected'` },
    { name: 'A longer one is, and the board loses its live colours', act: () => sleep(3000), expect: `document.title.startsWith('Not connected') && /^Not connected since \\d/.test(T.css('.af-lost').innerText) && getComputedStyle(T.css('.react-flow__viewport')).filter === 'grayscale(1)'`, settle: 4000 },
    { name: 'The timers on its cards stand still', act: async () => { b.evaluate(`(window.__time = T.node('Worker: docs').innerText, true)`); await sleep(2500) }, expect: `!!T.css('.af-lost') && /\\d+m \\d+s/.test(window.__time) && T.node('Worker: docs').innerText === window.__time` },
    { name: 'Orca is back: the board catches up by itself', act: () => {}, expect: `!T.css('.af-lost') && T.css('.af-conn').innerText.endsWith('running') && getComputedStyle(T.css('.react-flow__viewport')).filter === 'none'`, settle: 25000 },
    { name: 'The bottom panel starts as a bar of tabs', act: () => {}, expect: `T.css('.af-bottom').offsetHeight === 36 && !!T.tab('History') && !T.css('.af-bottom-body')` },
    { name: 'Open it from the toolbar', act: () => b.toolbar('Timeline panel'), expect: `!!T.css('.af-bottom-body') && T.tab('Timeline').getAttribute('data-state') === 'active'` },
    { name: 'Errors lists the failure that needs you, though it is older than the page', act: () => b.click('tab', /^Errors/), expect: `T.all('.af-bottom-body [data-row]').length === Number(T.css('.af-bottom [role=tab][data-state=active]').innerText.replace(/\\D/g, '')) && T.css('.af-bottom-body').innerText.includes('Failed: 2 of 14 tests fail')` },
    { name: 'And back to the timeline', act: () => b.click('tab', 'Timeline'), expect: `T.tab('Timeline').getAttribute('data-state') === 'active'` },
    { name: 'The menu says that it is on', act: async () => { b.click('button', 'More controls'); await sleep(300) }, expect: `T.menuText('Timeline panel').getAttribute('aria-checked') === 'true' && T.menuText('Inspector').getAttribute('aria-checked') !== null` },
    { name: 'Esc closes the menu', act: () => b.key('Escape'), expect: `!T.open('menu') && !!T.css('.af-bottom-body')` },
    { name: 'Close it with its own button', act: () => b.click('button', 'Close panel'), expect: `T.css('.af-bottom').offsetHeight === 36` },
    { name: 'A click on “History” opens it there', act: () => b.click('tab', /^History/), expect: `T.text().includes('Pick two runs')`, settle: 3000 },
    {
      name: 'Agents change while a run in History has focus (no “new” button there)',
      act: async () => {
        b.evaluate(`(T.css('.af-bottom-body [data-row]').focus({ focusVisible: true }), true)`)
        await server.setAgentState('w_live', 'waiting')
        await server.setAgentState('w_live', 'working')
        await sleep(1000) // the button came with the live update
      },
      expect: `!!T.css('.af-bottom-body [data-row]:focus') && !T.all('.af-bottom-tools button').some((e) => / new$/.test(e.innerText))`
    },
    { name: 'Replay a past run: its cards show, though only active agents did', act: () => { b.click('button', 'Close inspector'); b.click('radio', 'Active'); b.click('button', 'Replay') }, expect: `T.all('.react-flow__node').length > 1 && T.btn('All').getAttribute('data-state') === 'on' && T.btn('Active').disabled && JSON.parse(localStorage.getItem('agent-flow:dashboard-view')).filters.activeOnly === true && !T.css('.af-side-filter')`, settle: 3000 },
    { name: 'A failure in the replay: its reason, and no Retry', act: () => b.clickCard('Worker: tests'), expect: `T.css('.af-failure').innerText.includes('2 of 14') && T.css('.af-failure').innerText.includes('Go back to live') && !T.css('.af-failure').innerText.includes('Retry')` },
    { name: 'Back to live, and to the active agents', act: () => { b.click('button', 'Close inspector'); b.click('button', 'Back to live') }, expect: `!!T.btn('Collapse Working') && T.all('.react-flow__node').length > 1 && T.btn('Active').getAttribute('data-state') === 'on'` },
    { name: 'All of them, for the next steps', act: () => b.click('radio', 'All'), expect: `T.btn('All').getAttribute('data-state') === 'on'` },
    { name: 'Pick today’s run', act: () => b.click('checkbox', /Compare: \[Test fixture\] Build the login page$/), expect: `T.text().includes('Pick one more run')` },
    { name: 'Pick yesterday’s', act: () => b.click('checkbox', /yesterday/), expect: `T.text().includes('2 runs picked')` },
    { name: 'Click “Compare”', act: () => b.click('button', 'Compare'), expect: `T.open('dialog') && (() => { const change = (task) => T.all('.af-compare-table [role=row]').find((r) => r.innerText.startsWith(task)).lastElementChild.innerText; return change('Write login tests') === 'Now failing' && change('Build login form') === 'Fixed' })()`, settle: 3000 },
    { name: 'Close the comparison', act: () => b.key('Escape'), expect: `!T.open('dialog')` },
    // Screen readers: a worker becoming blocked is announced at once (assertive), a finish politely.
    { name: 'A worker gets blocked (announced)', act: () => server.setAgentState('w_live', 'blocked'), expect: `(document.querySelector('.af-sr-only[role=alert]') || {}).textContent === 'Worker: API is blocked and needs you.'`, settle: 4000 },
    { name: 'It finishes (announced politely)', act: () => server.setAgentState('w_live', 'done'), expect: `(document.querySelector('.af-sr-only[role=status]') || {}).textContent === 'Worker: API finished.'`, settle: 4000 },
    // Auto-layout drops the positions a person gave their cards, so it offers them back.
    { name: 'Open the board with a card someone moved', act: async () => { b.evaluate(`(() => { const key = 'agent-flow:dashboard-view'; const view = JSON.parse(localStorage.getItem(key) || '{}'); localStorage.setItem(key, JSON.stringify({ ...view, positions: { 'hierarchy:projects': { w_live: { x: 40, y: 640 } } } })); return true })()`); await b.reload() }, expect: `T.css('.react-flow__node[data-id=w_live]').style.transform === 'translate(40px, 640px)'`, settle: 6000 },
    { name: 'Press l twice: auto-layout, and one Undo', act: () => { b.key('l'); b.key('l') }, expect: `T.css('.react-flow__node[data-id=w_live]').style.transform !== 'translate(40px, 640px)' && T.all('.af-toast').length === 1 && !!T.btn('Undo')` },
    { name: 'Undo puts the card back', act: () => b.click('button', 'Undo'), expect: `T.css('.react-flow__node[data-id=w_live]').style.transform === 'translate(40px, 640px)' && !T.css('.af-toast')` },
    { name: 'The same from the board’s own buttons', act: async () => { b.click('button', 'Auto-layout'); await sleep(400) }, expect: `T.css('.react-flow__node[data-id=w_live]').style.transform !== 'translate(40px, 640px)' && !!T.btn('Undo')` },
    { name: 'Undo that too', act: () => b.click('button', 'Undo'), expect: `T.css('.react-flow__node[data-id=w_live]').style.transform === 'translate(40px, 640px)'` },
    // Layout off the main thread: a box jumps from 7 to 87 cards, then to 92. Long tasks are logged in the note.
    { name: 'Show the flat canvas', act: () => b.click('radio', 'Flat'), expect: `T.all('.react-flow__node-project').length === 0` },
    { name: 'Back to project boxes', act: () => b.click('radio', 'Boxes'), expect: `T.all('.react-flow__node-project').length > 0` },
    { name: 'The worker spawns 80 sub-agents at once', act: async () => { b.evaluate('(window.__afLong = [], true)'); await server.grow(80) }, expect: `T.text().includes('Sub-agent') && (window.__afErrors || []).length === 0`, settle: 4000 },
    { name: 'Exact layout arrives (no overlapping cards)', act: () => sleep(1500), expect: `(() => { const r = T.all('.react-flow__node:not(.react-flow__node-project)').map((n) => n.getBoundingClientRect()).filter((x) => x.width > 0); return r.every((a, i) => r.every((c, j) => j <= i || a.right <= c.left + 1 || c.right <= a.left + 1 || a.bottom <= c.top + 1 || c.bottom <= a.top + 1)) })()`, settle: 3000 },
    { name: 'Five more join (box re-laid in the worker)', act: () => server.grow(5), expect: `(window.__afErrors || []).length === 0`, settle: 2000 },
    // Budget on the hot paths after the burst (src/ui/graph/perf.ts): p95 of main-thread work, in ms. The
    // summary is printed from `act` (once) so the numbers land in the log even when the budget fails.
    { name: 'Perf budget: graph build and layout', act: () => console.log(`     perf ${JSON.stringify(b.evaluate('window.__afPerf.summary()'))}`), expect: `(() => { const s = window.__afPerf.summary(); return (s.build || {}).p95 < 120 && (s.layout || {}).p95 < 250 })()` },
    // New-version notice (the stand-in pretends 0.1.6 is out; Update needs approval in this case).
    { name: 'A newer version is announced', act: async () => { await server.updateOn(); await b.reload() }, expect: `!!T.css('.af-update') && T.text().includes('Agent Flow 0.1.6 is available')`, settle: 6000 },
    { name: 'Click “Update” (approval needed)', act: () => b.click('button', 'Update'), expect: `T.open('dialog') && (document.getElementById('af-update-cmd') || {}).value.includes('--approve') && T.text().includes('orca-ide')`, check: async () => (await sent('update.run')).length === 1 },
    { name: 'Close the approval dialog', act: () => b.key('Escape'), expect: `!T.open('dialog')` },
    { name: 'Click “Later” on the notice', act: () => b.click('button', 'Later'), expect: `!T.css('.af-update')` },
    // The occasional "star on GitHub" prompt (the worker decides when; the stand-in forces it here).
    { name: 'Star prompt appears (after real use)', act: async () => { await server.starOn(); await b.reload() }, expect: `!!T.css('.af-star') && T.text().includes('Enjoying Agent Flow?')`, settle: 6000 },
    { name: 'It is no dialog to finish first: “/” still searches', act: () => b.key('/'), expect: `!!T.css('.af-star') && document.activeElement === T.label('Find an agent')` },
    { name: 'Click “Later” (asks again in 30 days)', act: () => b.click('button', 'Later'), expect: `!T.css('.af-star')`, check: async () => (await sent('star.answer', (c) => c.params.answer === 'later')).length === 1 },
    // Library scrollbars (Radix Scroll Area): the long sidebar shows a thin themed scrollbar on hover.
    { name: 'Hover the long sidebar (scrollbar)', act: async () => { b.click('button', 'Expand Finished'); b.click('button', 'Expand Projects'); b.click('button', 'Expand Accounts and models'); b.hover('button', 'Collapse Finished'); await sleep(500) }, expect: `!!document.querySelector('.af-side.left .af-ui-scrollbar[data-state=visible] .af-ui-scroll-thumb')` },
    {
      name: 'A search typed further down starts at its first match',
      act: () => {
        const scroller = `T.css('.af-side.left .af-ui-scroll-viewport')`
        b.evaluate(`(${scroller}.scrollTop = 9999, window.__was = ${scroller}.scrollTop, true)`)
        b.click('searchbox', 'Find an agent')
        b.type('fixture')
      },
      expect: `window.__was > 0 && T.css('.af-side.left .af-ui-scroll-viewport').scrollTop === 0 && T.all('.af-side.left .af-list-row').length > 5`
    }
  ]
}

/** The same features at narrow sizes (Orca's side panel, a small window, a phone): compact layout. */
export function compactSteps(b: Browser) {
  return [
    { name: 'Loads in the compact layout', act: () => {}, expect: `T.all('.react-flow__node').length > 0 && !!document.querySelector('.af-compact')` },
    { name: 'Toolbar is one row and fits', act: () => {}, expect: `(() => { const t = T.css('.af-toolbar'); return document.documentElement.scrollWidth <= innerWidth + 1 && t.offsetHeight <= 46 && t.scrollWidth <= t.clientWidth && !!T.btn('More controls') })()` },
    { name: 'Open “More controls”', act: () => b.click('button', 'More controls'), expect: `T.open('menu') && T.text().includes('Team and role labels')` },
    { name: 'Close it', act: () => b.key('Escape'), expect: `!T.open('menu')` },
    { name: 'Open “needs you”', act: () => b.click('button', /needs? you$/), expect: `T.open('menu')` },
    { name: 'Pick the blocked worker (inspector overlay)', act: () => b.click('menuitem', /Worker: docs/), expect: `!T.open('menu') && !!T.tab('Chat')` },
    { name: 'Open the Chat tab', act: () => b.click('tab', /^Chat/), expect: `T.tab('Chat').getAttribute('data-state') === 'active'`, settle: 2000 },
    { name: 'Message toolbar is one row', act: () => {}, expect: ONE_ROW },
    { name: 'Inspector fits the width', act: () => {}, expect: `document.querySelector('.af-side.right').getBoundingClientRect().right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1` },
    { name: 'Close the inspector', act: () => b.click('button', 'Close inspector'), expect: `!T.tab('Chat')` },
    { name: 'Open the run dropdown', act: () => b.click('combobox', 'Orchestration run'), expect: `T.open('listbox')` },
    { name: 'Pick the test run', act: () => b.click('option', /Build the login page/), expect: `!T.open('listbox')` },
    { name: 'Ctrl+A shows the batch bar', act: () => b.key('Control+a'), expect: `!!T.css('.af-selection-bar') && T.css('.af-selection-bar').getBoundingClientRect().right <= innerWidth + 1 && T.css('.af-selection-bar').scrollWidth <= T.css('.af-selection-bar').clientWidth + 1` },
    { name: 'Esc clears it', act: () => b.key('Escape'), expect: `!T.css('.af-selection-bar')` }
  ]
}

export const PANEL = { width: 420, height: 860, ready: '[data-row]' }

/** Orca's side panel (panel.html): the agents as a list, with the board one press away. */
export function panelSteps(b: Browser, server: Pick<Server, 'setAgentState'>) {
  const row = `document.activeElement.closest('[data-row]')`
  return [
    { name: 'A new person starts on the list', act: async () => { await sleep(800); b.evaluate('(localStorage.clear(), true)'); await b.reload(PANEL) }, expect: `document.documentElement.dataset.surface === 'panel' && T.btn('Board').getAttribute('data-state') === 'off' && !T.css('.react-flow') && !!T.btn('Collapse Working')`, settle: 6000 },
    { name: 'The switch says how many need you', act: () => {}, expect: `T.css('.af-compact-count').innerText === T.css('#af-section-count-attention').innerText + (T.css('#af-section-count-attention').innerText === '1' ? ' needs you' : ' need you')` },
    { name: 'A search for a failed worker finds its task', act: () => { b.click('searchbox', 'Find an agent'); b.type('worker tests') }, expect: `T.all('.af-list-row').length === 1 && ${ONE_FAILURE}` },
    { name: 'Clear it', act: () => { b.evaluate(`(T.label('Find an agent').select(), true)`); b.key('Backspace') }, expect: `T.label('Find an agent').value === '' && !!T.btn('Collapse Working')` },
    { name: 'Nothing scrolls sideways', act: () => {}, expect: `document.documentElement.scrollWidth <= innerWidth && T.all('.af-ui-scroll-viewport').every((v) => v.scrollWidth <= v.clientWidth)` },
    { name: 'Rows are 44 px and every button is at least 24 px', act: () => {}, expect: `T.all('.af-list-row').every((r) => r.offsetHeight >= 44) && T.all('button, input').every((e) => { const r = e.getBoundingClientRect(); return r.width >= 24 && r.height >= 24 })` },
    // Kept from an earlier visit; in the panel only the More menu has the project picker.
    { name: 'A saved project filter is named above the groups', act: async () => { b.evaluate(`(() => { const key = 'agent-flow:dashboard-view'; const view = JSON.parse(localStorage.getItem(key) || '{}'); localStorage.setItem(key, JSON.stringify({ ...view, filters: { ...view.filters, projectKey: 'project:gone' } })); return true })()`); await b.reload(PANEL) }, expect: `T.css('.af-side-filter').innerText.includes('a project that is gone') && T.css('#af-section-count-working').innerText === '0'`, settle: 6000 },
    { name: '“Show all” clears it', act: () => b.click('button', 'Show all projects and runs'), expect: `!T.css('.af-side-filter') && Number(T.css('#af-section-count-working').innerText) > 0 && document.activeElement.closest('.af-side-section')` },
    { name: 'A decision opens: Enter on its row shows the question over the list', act: async () => { openDecision(b); await sleep(500); b.evaluate(`(document.querySelector('[data-row="gate:g_fx"]').focus(), true)`); b.key('Enter') }, expect: `${ANSWERING} && document.documentElement.scrollWidth <= innerWidth && T.css('.af-side.right').scrollWidth <= innerWidth` },
    { name: 'Esc twice goes back to the row', act: () => { b.key('Escape'); b.key('Escape') }, expect: `!T.css('.af-decision') && ${row} && ${row}.dataset.row === 'gate:g_fx'` },
    { name: 'Open it from “needs you” and answer', act: async () => { b.click('button', /needs? you$/); await sleep(300); b.click('menuitem', /Which date format/); await sleep(300); b.type('[Test fixture] ISO 8601'); b.key('Tab'); b.key('Enter') }, expect: ANSWERED },
    { name: 'Esc goes back to the list, where it is gone', act: async () => { await sleep(1500); b.key('Escape') }, expect: `!T.css('.af-decision') && !document.querySelector('[data-row="gate:g_fx"]') && !!document.activeElement.closest('.af-side-section')` },
    { name: 'Type “docs” in “Find an agent”', act: () => { b.click('searchbox', 'Find an agent'); b.type('docs') }, expect: `T.all('.af-list-row').length === 1` },
    { name: 'Tab to it and press Enter', act: () => { b.key('Tab'); b.key('Tab'); b.key('Enter') }, expect: `!!T.tab('Chat') && T.css('.af-side.right').innerText.startsWith('Worker: docs') && !!document.activeElement.closest('.af-side.right')` },
    { name: 'Esc goes back to the row', act: () => b.key('Escape'), expect: `!T.tab('Chat') && ${row} && ${row}.innerText.includes('Worker: docs')` },
    { name: 'Open the inspector from “needs you”', act: async () => { b.click('button', /needs? you$/); await sleep(300); b.click('menuitem', /Worker: docs/) }, expect: `!T.open('menu') && !!T.tab('Chat')` },
    { name: 'Answer it: the notification is clear of every button', act: () => b.click('button', /^1\s*Yes$/), expect: TOAST_IS_CLEAR, settle: 4000 },
    { name: 'Esc in a menu over it closes only the menu', act: async () => { b.click('button', /needs? you$/); await sleep(300); b.key('Escape') }, expect: `!T.open('menu') && !!T.tab('Chat')` },
    { name: 'Esc closes the inspector from the toolbar too', act: () => b.key('Escape'), expect: `!T.tab('Chat') && !!T.css('.af-list-row')` },
    { name: 'Show the board', act: () => b.click('radio', 'Board'), expect: `T.all('.react-flow__node').length > 0 && !T.css('.af-list-row')`, settle: 3000 },
    { name: 'Tap a card: the inspector covers the board', act: () => b.clickCard('Worker: docs'), expect: `!!T.tab('Chat')` },
    { name: 'Esc closes it, and the keyboard is on the card', act: () => b.key('Escape'), expect: `!T.tab('Chat') && (document.activeElement.getAttribute('aria-label') || '').includes('Worker: docs')` },
    { name: 'The board’s search button goes to the search in the list', act: () => b.click('button', 'Find an agent'), expect: `document.activeElement === T.label('Find an agent') && document.activeElement.value === 'docs' && !T.css('.react-flow')` },
    { name: 'Show the board again', act: () => b.click('radio', 'Board'), expect: `T.all('.react-flow__node').length > 0 && !T.css('.af-list-row')`, settle: 3000 },
    { name: 'Back to the list: the search is still there', act: () => b.click('radio', /^Agents/), expect: `T.label('Find an agent').value === 'docs' && T.all('.af-list-row').length === 1 && !T.css('.react-flow')` },
    { name: 'Activity: the timeline, with nothing cut off', act: () => b.click('radio', 'Activity'), expect: `T.tab('Timeline').getAttribute('data-state') === 'active' && !!T.css('.af-bottom-body') && !T.css('.af-bottom-toggle') && document.documentElement.scrollWidth <= innerWidth` },
    { name: 'Its Errors say when, and the reason in full', act: () => b.click('tab', /^Errors/), expect: `/\\d:\\d\\d/.test(T.css('.af-list.dated .when').innerText) && T.all('.af-list.dated .what').every((e) => e.scrollWidth <= e.clientWidth)` },
    { name: 'Compare two runs: what changed is in sight', act: async () => { b.click('tab', 'History'); await sleep(800); b.evaluate(`(T.all('.af-compare-pick input').forEach((e) => e.click()), true)`); await sleep(300); b.click('button', 'Compare') }, expect: `(() => { const t = T.css('.af-compare-table'); return t.scrollWidth <= t.clientWidth && T.text().includes('Now failing') })()`, settle: 3000 },
    { name: 'Close it', act: () => b.click('button', 'Close'), expect: `!T.open('dialog')` },
    { name: 'Its History: replay a run, on the board', act: async () => { b.click('tab', 'History'); await sleep(800); b.click('button', 'Replay') }, expect: `T.all('.react-flow__node').length > 1 && !T.css('.af-bottom') && T.all('.af-replay-bar > *').every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })`, settle: 3000 },
    { name: 'Back to live, and to the list', act: async () => { b.click('button', 'Back to live'); await sleep(300); b.click('radio', /^Agents/) }, expect: `T.label('Find an agent').value === 'docs' && T.all('.af-list-row').length === 1 && !T.css('.af-replay-bar')` },
    { name: 'The focused agent is answered: focus goes with it', act: async () => { b.evaluate(`(T.css('.af-list-row').focus(), true)`); await server.setAgentState('w_block', 'working') }, expect: `!T.css('#af-section-attention') && document.activeElement.dataset.row === 'w_block' && !!document.activeElement.closest('#af-section-working')`, settle: 3000 }
  ]
}
