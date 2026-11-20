# Lecture: React wrap-up

**Class:** CS 2610
**Date:** Nov 20, 2026
**Module:** 4

## Agentic AI

## 1. Vite (3 min)
- Browsers can't run JSX or npm imports as written. Vite translates and serves them.
- `npm run dev`: fast dev server, hot reload.
- `npm run build`: production files in `dist`.

## 2. Components and props (5 min)
- Component = a function that returns JSX.
- Props = read-only inputs, passed parent to child.
- One root element per return.

```jsx
function Greeting({ name }) {
  return <p>Hello, {name}!</p>;
}

<Greeting name="Ada" />
```

## 3. State (14 min)
- The UI is a function of state. Action changes state, state changes view. Never touch the DOM.
- `useState` returns the current value and a setter.
- Setting state is not instant: the variable keeps its old value until the next render.
- If the new value depends on the old, pass a function.
- State is immutable: replace it, don't mutate it.
- Controlled input: `value` plus `onChange`.
- Rendering a list: `map` with a stable `key`.
- Shared state lives in the parent. Pass the value and setter down as props.

```jsx
const [count, setCount] = useState(0);
<button onClick={() => setCount((n) => n + 1)}>{count}</button>

setItems([...items, newItem]);   // not items.push(newItem)
```

## 4. Effects (14 min)
- Rendering must be pure. Fetches, timers, subscriptions and `document.title` are side effects.
- Side effects go in `useEffect`, which runs after render.
- Dependency array:
  - none: runs after every render
  - `[]`: once, on mount
  - `[a, b]`: when `a` or `b` change
- List every prop or state value the effect uses in the array, or it reads stale values.
- Return a cleanup function for timers and subscriptions.
- The effect callback can't be `async`.
- Never fetch in the component body: it runs on every render and can loop.
- Fetch pattern: state, effect, set state. Handle loading and errors.
- Robust version: ignore stale responses if the ID changes mid-request (`AbortController`).
- Move effect logic into custom hooks (`useSomething`). Hooks share logic, not data.

```jsx
useEffect(() => {
  fetch(`/api/users/${userId}`)
    .then((res) => res.json())
    .then(setUser);
}, [userId]);

useEffect(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}, []);
```

## 5. SPAs and routing (12 min)
- Multi-page app: every click loads a new HTML page.
- Single-page app: one HTML page, JavaScript swaps the UI.
- Pros: responsive, keeps state, feels like an app.
- Cons: slower first load, SEO and shareable links need care, more tooling.
- Hand-rolled routing breaks back, refresh and bookmarks. The URL must decide the view, so use React Router.
- Pieces: `BrowserRouter`, `Routes` and `Route`, `Link`, `useNavigate`, `useParams`, `useLocation`.
- Use `Link`, not `<a>`: it navigates without a full page reload.
- Nested routes share a layout. `Outlet` is where the matched child renders. The index route is the default child.
- Express's job: API routes return JSON. A catch-all returns the SPA's HTML so refreshing `/anything` works.

```jsx
<Routes>
  <Route path="/" element={<Home />} />
  <Route path="users/:userId" element={<UserProfile />} />
</Routes>
```

```js
// API and static routes first, then:
app.get("*", (req, res) => res.render("index"));
```

## Close (2 min)
The path: Express sends JSON, an effect fetches it, state stores it, components show it, routes pick the page.

