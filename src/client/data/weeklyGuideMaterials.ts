import type { LearningProgram, LearningProgramWeek } from '../../shared/types.ts';

export interface WeeklyQuizQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
}

export interface WeeklyStudyGuide {
  videoLabel: string;
  videoUrl: string;
  notes: string[];
  usefulMaterials: Array<{ label: string; url: string }>;
  questions: WeeklyQuizQuestion[];
}

interface TopicModule {
  keywords: string[];
  videoLabel: string;
  videoUrl: string;
  notes: string[];
  usefulMaterials: Array<{ label: string; url: string }>;
  questions: WeeklyQuizQuestion[];
}

const TOPIC_MODULES: TopicModule[] = [
  {
    keywords: ['get set up', 'environment', 'browser tools', 'devtools', 'tooling', 'scratch', 'habits'],
    videoLabel: 'Google Chrome Developer Tools Crash Course (Traversy Media)',
    videoUrl: 'https://www.youtube.com/watch?v=x4q86IjJFag',
    notes: [
      'Use Browser DevTools (Elements, Console, Network, and Device Toolbar) to inspect live HTML/CSS and debug network requests.',
      'Organize your local workspace with a clean project folder, code editor, and consistent file naming (lowercase, no spaces).',
      'Check HTTP status codes in the Network tab (200 OK, 404 Not Found, 500 Server Error) when testing pages and APIs.',
    ],
    usefulMaterials: [
      { label: 'MDN Environment Setup Guide', url: 'https://developer.mozilla.org/en-US/curriculum/getting-started/environment-setup/' },
      { label: 'Chrome DevTools Official Docs', url: 'https://developer.chrome.com/docs/devtools/' },
    ],
    questions: [
      {
        id: 'setup-1',
        prompt: 'Which Chrome DevTools panel lets you inspect and live-edit DOM elements and CSS styles?',
        options: ['Network', 'Elements', 'Application', 'Memory'],
        correctIndex: 1,
        explanation: 'The Elements panel displays the live DOM tree and computed/applied CSS styles.',
      },
      {
        id: 'setup-2',
        prompt: 'Where in Chrome DevTools do you check whether an API request returned HTTP 200, 401, or 404?',
        options: ['Elements', 'Network', 'Sources', 'Performance'],
        correctIndex: 1,
        explanation: 'The Network tab records every HTTP request, status code, header, and response payload.',
      },
      {
        id: 'setup-3',
        prompt: 'What does the Device Toolbar (Toggle Device Emulation) in DevTools test?',
        options: [
          'Database indexing',
          'Responsive layouts across mobile and tablet viewport sizes',
          'Server TLS certificates',
          'Git branch merges',
        ],
        correctIndex: 1,
        explanation: 'Device mode simulates mobile/tablet screen widths and touch viewports.',
      },
      {
        id: 'setup-4',
        prompt: 'Which panel prints console.log() output and uncaught JavaScript runtime errors?',
        options: ['Console', 'Elements', 'Lighthouse', 'Security'],
        correctIndex: 0,
        explanation: 'The Console panel shows log messages, warnings, and uncaught exceptions.',
      },
      {
        id: 'setup-5',
        prompt: 'Why should project filenames avoid spaces and use consistent lowercase naming?',
        options: [
          'It prevents broken URLs and case-sensitivity bugs between Windows, macOS, and Linux servers',
          'Browsers cannot render files longer than 5 characters',
          'It speeds up CPU clock speed',
          'HTML requires uppercase filenames',
        ],
        correctIndex: 0,
        explanation: 'Linux production servers are case-sensitive, and spaces in URLs require percent-encoding.',
      },
    ],
  },
  {
    keywords: ['html', 'semantic', 'accessibility', 'aria', 'document structure', 'inclusive'],
    videoLabel: 'Learn HTML5 and CSS3 From Scratch - Full Course (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=mU6anWqZJcc',
    notes: [
      'Use semantic HTML landmarks (<header>, <nav>, <main>, <article>, <footer>) so screen readers and search engines understand structure.',
      'Pair every form <input> with a <label htmlFor="..."> and provide descriptive alt text on all meaningful <img> elements.',
      'Use native <button> for actions and <a href="..."> for navigation so keyboard users can operate every control.',
    ],
    usefulMaterials: [
      { label: 'MDN HTML Elements Reference', url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element' },
      { label: 'web.dev Learn Accessibility', url: 'https://web.dev/learn/accessibility/' },
    ],
    questions: [
      {
        id: 'html-1',
        prompt: 'Which HTML element best represents the dominant, unique content of a document body?',
        options: ['<div class="main">', '<main>', '<section>', '<header>'],
        correctIndex: 1,
        explanation: 'The <main> landmark identifies the primary content of the page for assistive technologies.',
      },
      {
        id: 'html-2',
        prompt: 'What is the minimum WCAG AA contrast ratio for normal body text?',
        options: ['2.0:1', '3.0:1', '4.5:1', '7.0:1'],
        correctIndex: 2,
        explanation: 'WCAG AA requires at least 4.5:1 contrast for normal text and 3.0:1 for large text.',
      },
      {
        id: 'html-3',
        prompt: 'Why should interactive controls use <button> instead of a clickable <div>?',
        options: [
          '<button> supports keyboard focus, Enter/Space activation, and screen-reader roles natively',
          '<div> cannot receive CSS styling',
          '<button> automatically submits to a database',
          '<div> is deprecated in HTML5',
        ],
        correctIndex: 0,
        explanation: 'Native <button> elements provide built-in keyboard accessibility and ARIA semantics.',
      },
      {
        id: 'html-4',
        prompt: 'What does the alt attribute on an <img> element provide?',
        options: [
          'A tooltip only for mouse hover',
          'A text alternative read by screen readers and shown if the image fails to load',
          'Image compression settings',
          'The CSS width of the image',
        ],
        correctIndex: 1,
        explanation: 'alt text conveys the meaning of the image to assistive technology and appears when the image cannot load.',
      },
      {
        id: 'html-5',
        prompt: 'How do you explicitly associate a <label> with an <input id="email">?',
        options: ['name="email"', 'for="email" (htmlFor="email" in JSX)', 'title="email"', 'placeholder="email"'],
        correctIndex: 1,
        explanation: 'Matching the label’s for/htmlFor attribute to the input’s id links them for screen readers and click focus.',
      },
    ],
  },
  {
    keywords: ['css', 'flexbox', 'grid', 'typography', 'visual hierarchy', 'responsive', 'styling', 'layout'],
    videoLabel: 'CSS Tutorial - Zero to Hero Complete Course (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=1Rs2ND1ryYc',
    notes: [
      'Use CSS Flexbox for one-dimensional alignment (rows or columns) and CSS Grid for two-dimensional page layouts.',
      'Use relative units (rem, %, fr, clamp()) and media queries (@media) so layouts adapt cleanly to mobile screens.',
      'Keep spacing, colors, and border radii in CSS custom properties (:root variables) for consistent theming.',
    ],
    usefulMaterials: [
      { label: 'MDN CSS Layout & Grid Guide', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout' },
      { label: 'web.dev Learn CSS', url: 'https://web.dev/learn/css/' },
    ],
    questions: [
      {
        id: 'css-1',
        prompt: 'When should you prefer CSS Grid over CSS Flexbox?',
        options: [
          'Only when styling inline text',
          'When controlling both rows and columns in a two-dimensional layout',
          'When hiding elements from screen readers',
          'Flexbox cannot wrap items onto multiple lines',
        ],
        correctIndex: 1,
        explanation: 'CSS Grid is designed for two-dimensional layouts (rows and columns simultaneously).',
      },
      {
        id: 'css-2',
        prompt: 'What does box-sizing: border-box do?',
        options: [
          'Includes padding and border inside the element’s declared width and height',
          'Removes all margins',
          'Centers text vertically',
          'Converts inline elements to grid',
        ],
        correctIndex: 0,
        explanation: 'border-box prevents padding and borders from unexpectedly expanding an element beyond its set width.',
      },
      {
        id: 'css-3',
        prompt: 'Why is rem preferred over px for font sizes and spacing?',
        options: [
          'rem scales relative to the root font size, respecting user browser accessibility zoom/font settings',
          'px is not supported in modern browsers',
          'rem only works on mobile devices',
          'px cannot be used with Flexbox',
        ],
        correctIndex: 0,
        explanation: 'rem units respect the user’s browser root font-size preferences.',
      },
      {
        id: 'css-4',
        prompt: 'Which CSS property creates space *inside* an element’s border?',
        options: ['margin', 'padding', 'gap', 'outline'],
        correctIndex: 1,
        explanation: 'Padding adds space between content and border; margin adds space outside the border.',
      },
      {
        id: 'css-5',
        prompt: 'What does repeat(auto-fit, minmax(220px, 1fr)) do in CSS Grid?',
        options: [
          'Automatically wraps responsive columns without needing fixed breakpoints',
          'Hides columns on desktop',
          'Fixes the grid to exactly 1 column',
          'Disables scrolling',
        ],
        correctIndex: 0,
        explanation: 'auto-fit with minmax() creates fluid, responsive multi-column grids automatically.',
      },
    ],
  },
  {
    keywords: ['react', 'component', 'jsx', 'hooks'],
    videoLabel: 'React Course - Beginner Tutorial (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=bMknfKXIFA8',
    notes: [
      'Build small, single-purpose React components and pass data down via typed props.',
      'Keep state minimal: derive filtered lists, totals, and percentages during render instead of duplicating state.',
      'Always treat state arrays and objects as immutable when calling setState so React detects reference changes.',
    ],
    usefulMaterials: [
      { label: 'React Official Documentation', url: 'https://react.dev/learn' },
      { label: 'React TypeScript Cheatsheet', url: 'https://react.dev/learn/typescript' },
    ],
    questions: [
      {
        id: 'react-1',
        prompt: 'Why should React state updates treat arrays and objects as immutable?',
        options: [
          'Mutating state in place can skip re-renders because React compares object references',
          'JavaScript forbids modifying objects',
          'Immutable updates bypass TypeScript checks',
          'React only supports string state',
        ],
        correctIndex: 0,
        explanation: 'React detects state changes by reference equality, so creating new copies triggers reliable re-renders.',
      },
      {
        id: 'react-2',
        prompt: 'Why does React require a stable key prop on items rendered with .map()?',
        options: [
          'So React can match elements across renders without losing focus or state',
          'To encrypt the DOM',
          'To sort arrays automatically',
          'To style elements',
        ],
        correctIndex: 0,
        explanation: 'Unique, stable keys help React reconcile list additions, removals, and reorders accurately.',
      },
      {
        id: 'react-3',
        prompt: 'When should you use useEffect in React?',
        options: [
          'To synchronize with external systems (fetching APIs, timers, event listeners)',
          'For every mathematical calculation',
          'Instead of props',
          'Only for CSS styling',
        ],
        correctIndex: 0,
        explanation: 'useEffect is for synchronizing with external systems; derived values belong directly in render.',
      },
      {
        id: 'react-4',
        prompt: 'What happens if you forget the cleanup function for setInterval inside useEffect?',
        options: [
          'Multiple intervals can stack and leak memory when the component re-renders or unmounts',
          'TypeScript refuses to compile',
          'The interval runs backwards',
          'CSS animations stop',
        ],
        correctIndex: 0,
        explanation: 'Returning () => clearInterval(id) cleans up timers on unmount or dependency change.',
      },
      {
        id: 'react-5',
        prompt: 'What is a controlled input in React?',
        options: [
          'An input whose value is driven by React state and updated via onChange',
          'An input with disabled={true}',
          'An input stored in MongoDB directly',
          'An input without a label',
        ],
        correctIndex: 0,
        explanation: 'Controlled inputs keep form values in React state as the single source of truth.',
      },
    ],
  },
  {
    keywords: ['node', 'express', 'rest api', 'middleware', 'backend', 'authentication'],
    videoLabel: 'Node.js and Express.js - Full Course (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=Oe421EPjeBE',
    notes: [
      'Validate every incoming req.body and req.params field on the server before updating database state.',
      'Use Express middleware for cross-cutting concerns: JSON parsing, CORS, HTTPS/security headers, and rate limiting.',
      'Enforce server-side authorization (e.g., matching authUser.id) on every protected resource route.',
    ],
    usefulMaterials: [
      { label: 'Express Official Guide', url: 'https://expressjs.com/en/guide/routing.html' },
      { label: 'Node.js Crypto Docs', url: 'https://nodejs.org/api/crypto.html' },
    ],
    questions: [
      {
        id: 'node-1',
        prompt: 'What is the main purpose of Express middleware?',
        options: [
          'To compile TypeScript in the browser',
          'To run cross-cutting logic (auth, JSON parsing, logging, rate-limiting) before or after route handlers',
          'To replace MongoDB',
          'To style HTML templates',
        ],
        correctIndex: 1,
        explanation: 'Middleware functions process requests/responses in sequence before passing control via next().',
      },
      {
        id: 'node-2',
        prompt: 'Which HTTP status code indicates a request failed because the user is not authenticated?',
        options: ['200', '201', '401', '404'],
        correctIndex: 2,
        explanation: '401 Unauthorized indicates missing or invalid authentication credentials.',
      },
      {
        id: 'node-3',
        prompt: 'Which HTTP status code should be returned when an authenticated user lacks permission for an admin route?',
        options: ['200', '403', '404', '301'],
        correctIndex: 1,
        explanation: '403 Forbidden means the user is authenticated but not authorized.',
      },
      {
        id: 'node-4',
        prompt: 'Why should password hashes be compared with crypto.timingSafeEqual?',
        options: [
          'To prevent timing side-channel attacks that leak matching bytes',
          'To compress the hash',
          'To decrypt the password',
          'To skip salting',
        ],
        correctIndex: 0,
        explanation: 'timingSafeEqual takes constant time regardless of where two buffers first differ.',
      },
      {
        id: 'node-5',
        prompt: 'Why must Express trust proxy be enabled when behind Render, Railway, or Nginx?',
        options: [
          'So req.secure and req.ip accurately read X-Forwarded-Proto and client IP headers',
          'To disable HTTPS',
          'To serve CSS faster',
          'To bypass CORS',
        ],
        correctIndex: 0,
        explanation: 'Reverse proxies terminate TLS and forward client protocol/IP via X-Forwarded-* headers.',
      },
    ],
  },
  {
    keywords: ['javascript', 'es6', 'dom', 'async', 'interactivity', 'algorithm', 'regex', 'oop', 'functional'],
    videoLabel: 'JavaScript Programming - Full Course (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=jS4aFq5-91M',
    notes: [
      'Prefer const by default and let when reassignment is needed; avoid var to prevent function-scope bugs.',
      'Use array methods (.map, .filter, .reduce) and pure functions to keep transformations predictable.',
      'Use async/await with try/catch when calling fetch(), and always check response.ok before parsing JSON.',
    ],
    usefulMaterials: [
      { label: 'MDN JavaScript Guide', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide' },
      { label: 'MDN Fetch API Reference', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API' },
    ],
    questions: [
      {
        id: 'js-1',
        prompt: 'What does fetch() do when a server returns HTTP 404 or 500?',
        options: [
          'It automatically throws an exception',
          'It resolves normally with response.ok === false',
          'It retries the request 3 times',
          'It returns null',
        ],
        correctIndex: 1,
        explanation: 'fetch() only rejects on network failures; HTTP error statuses resolve with response.ok === false.',
      },
      {
        id: 'js-2',
        prompt: 'Which array method creates a new array containing only elements that pass a condition?',
        options: ['Array.prototype.forEach', 'Array.prototype.filter', 'Array.prototype.push', 'Array.prototype.splice'],
        correctIndex: 1,
        explanation: 'filter() returns a new array of elements for which the predicate returns true.',
      },
      {
        id: 'js-3',
        prompt: 'What is the difference between === and == in JavaScript?',
        options: [
          '=== checks both value and type without implicit type coercion',
          '== is faster than ===',
          '=== only works on numbers',
          'There is no difference',
        ],
        correctIndex: 0,
        explanation: 'Strict equality (===) avoids surprising type-coercion bugs like "0" == false.',
      },
      {
        id: 'js-4',
        prompt: 'What does async/await syntax desugar to under the hood?',
        options: ['WebSockets', 'Promises', 'CSS transitions', 'SQL transactions'],
        correctIndex: 1,
        explanation: 'async functions always return a Promise, and await pauses until a Promise settles.',
      },
      {
        id: 'js-5',
        prompt: 'Why should you handle JSON.parse() inside a try/catch block when reading untrusted text?',
        options: [
          'Malformed JSON throws a SyntaxError that would otherwise crash execution',
          'JSON.parse returns a Promise',
          'JSON.parse mutates localStorage',
          'It is required by CSS',
        ],
        correctIndex: 0,
        explanation: 'Invalid JSON throws SyntaxError synchronously, so wrapping it prevents unhandled crashes.',
      },
    ],
  },
  {
    keywords: ['sql', 'database', 'postgresql', 'mongodb', 'data', 'analytics', 'power bi', 'visualization', 'cleaning'],
    videoLabel: 'SQL Tutorial - Full Database Course for Beginners (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=HXV3zeQKqGY',
    notes: [
      'Define primary keys and foreign-key constraints to preserve referential integrity across relational tables.',
      'Use parameterized queries or typed driver objects—never concatenate raw user input into SQL or NoSQL strings.',
      'Check for duplicates, missing values, and unit consistency before building visualizations or KPIs.',
    ],
    usefulMaterials: [
      { label: 'PostgreSQL Official Docs', url: 'https://www.postgresql.org/docs/current/' },
      { label: 'MongoDB CRUD Manual', url: 'https://www.mongodb.com/docs/manual/crud/' },
      { label: 'Microsoft Power BI Docs', url: 'https://learn.microsoft.com/en-us/power-bi/' },
    ],
    questions: [
      {
        id: 'data-1',
        prompt: 'What is the difference between INNER JOIN and LEFT JOIN in SQL?',
        options: [
          'LEFT JOIN keeps all rows from the left table even when no match exists in the right table',
          'INNER JOIN deletes unmatched rows from the database',
          'LEFT JOIN only works on primary keys',
          'There is no difference',
        ],
        correctIndex: 0,
        explanation: 'LEFT JOIN preserves every row from the left table and fills unmatched right columns with NULL.',
      },
      {
        id: 'data-2',
        prompt: 'Why is a foreign key used in a relational database?',
        options: [
          'To encrypt passwords',
          'To enforce a valid link between rows in two tables',
          'To speed up CSS rendering',
          'To store JSON files',
        ],
        correctIndex: 1,
        explanation: 'Foreign keys ensure child records reference existing parent records.',
      },
      {
        id: 'data-3',
        prompt: 'Which SQL clause filters groups created by GROUP BY?',
        options: ['WHERE', 'ORDER BY', 'HAVING', 'LIMIT'],
        correctIndex: 2,
        explanation: 'WHERE filters rows before grouping; HAVING filters aggregated groups after GROUP BY.',
      },
      {
        id: 'data-4',
        prompt: 'What is the safest way to prevent SQL or NoSQL injection?',
        options: [
          'Hide the database port',
          'Use parameterized queries / validated typed inputs instead of string concatenation',
          'Minify client JavaScript',
          'Use GET requests only',
        ],
        correctIndex: 1,
        explanation: 'Parameterized queries separate code/operators from user-supplied data values.',
      },
      {
        id: 'data-5',
        prompt: 'Before visualizing a dataset, what should you check first?',
        options: [
          'Duplicate records, missing values, and unit consistency',
          'Only the chart font color',
          'Whether the file name is uppercase',
          'Browser zoom level',
        ],
        correctIndex: 0,
        explanation: 'Data cleaning ensures metrics and charts reflect accurate, non-duplicated records.',
      },
    ],
  },
  {
    keywords: ['azure', 'cloud concepts', 'iaas', 'paas', 'saas'],
    videoLabel: 'Microsoft Azure Fundamentals AZ-900 Course (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=NKEFWyqJ5XA',
    notes: [
      'Understand the Shared Responsibility Model across IaaS, PaaS, and SaaS cloud deployments.',
      'Compare capital expenditure (CapEx) vs operational expenditure (OpEx) and consumption-based pricing.',
      'Use regions, availability zones, and resource groups to organize and isolate cloud workloads.',
    ],
    usefulMaterials: [
      { label: 'Microsoft Azure AZ-900 Training', url: 'https://learn.microsoft.com/en-us/training/courses/az-900t00' },
      { label: 'Azure Architecture Center', url: 'https://learn.microsoft.com/en-us/azure/architecture/' },
    ],
    questions: [
      {
        id: 'az-1',
        prompt: 'In cloud computing, which model gives you managed runtime/hosting without managing the underlying OS?',
        options: ['On-premises', 'IaaS', 'PaaS', 'Bare metal'],
        correctIndex: 2,
        explanation: 'Platform as a Service (PaaS) manages the OS and runtime so you deploy application code.',
      },
      {
        id: 'az-2',
        prompt: 'What is an Azure Availability Zone?',
        options: [
          'Physically separate datacenters within an Azure region with independent power, cooling, and networking',
          'A billing discount tier',
          'A local browser cache',
          'A Git branch',
        ],
        correctIndex: 0,
        explanation: 'Availability Zones protect workloads against single-datacenter failures.',
      },
      {
        id: 'az-3',
        prompt: 'Under the Shared Responsibility Model, who is ALWAYS responsible for your data and account access?',
        options: ['The cloud provider alone', 'The customer', 'The ISP', 'No one'],
        correctIndex: 1,
        explanation: 'Customers always own data classification, identity access, and client endpoints across IaaS/PaaS/SaaS.',
      },
      {
        id: 'az-4',
        prompt: 'What does horizontal scaling (scaling out) mean?',
        options: [
          'Adding more instances to handle load',
          'Adding more RAM to one machine',
          'Deleting logs',
          'Switching to HTTP',
        ],
        correctIndex: 0,
        explanation: 'Scaling out adds additional compute instances; scaling up increases specs of one instance.',
      },
      {
        id: 'az-5',
        prompt: 'Where should production connection strings and admin secrets be stored?',
        options: [
          'In environment variables / Key Vault outside Git',
          'Inside index.html',
          'In README.md',
          'In public/sitemap.xml',
        ],
        correctIndex: 0,
        explanation: 'Secrets must never be committed to source control or bundled in client assets.',
      },
    ],
  },
  {
    keywords: ['git', 'github', 'version control', 'pull request', 'actions', 'branch'],
    videoLabel: 'Git and GitHub for Beginners - Crash Course (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=RGOj5yH7evk',
    notes: [
      'Stage specific files with git add and write clear, focused commits describing why the change was made.',
      'Use .gitignore to exclude node_modules, dist, and .env files so secrets never enter Git history.',
      'Collaborate through feature branches and Pull Requests with automated tests before merging to main.',
    ],
    usefulMaterials: [
      { label: 'GitHub Docs — Getting Started', url: 'https://docs.github.com/en/get-started' },
      { label: 'Pro Git Official Book', url: 'https://git-scm.com/book/en/v2' },
    ],
    questions: [
      {
        id: 'git-1',
        prompt: 'What is the purpose of a .gitignore file?',
        options: [
          'To delete files from your computer',
          'To tell Git which untracked files/folders (like .env, node_modules, dist) should not be committed',
          'To encrypt commit messages',
          'To deploy to production',
        ],
        correctIndex: 1,
        explanation: '.gitignore prevents build artifacts, dependencies, and local secret files from being staged/committed.',
      },
      {
        id: 'git-2',
        prompt: 'Why should you use git push --force-with-lease instead of --force when rewriting a branch?',
        options: [
          'It refuses to overwrite remote commits if someone else pushed new work you have not fetched',
          'It skips authentication',
          'It compresses images automatically',
          'It creates a new repository',
        ],
        correctIndex: 0,
        explanation: '--force-with-lease protects teammates’ commits from being accidentally overwritten.',
      },
      {
        id: 'git-3',
        prompt: 'What does a GitHub Pull Request enable?',
        options: [
          'Reviewing diffs, running CI checks, and discussing changes before merging into main',
          'Bypassing branch protection',
          'Editing MongoDB directly',
          'Disabling HTTPS',
        ],
        correctIndex: 0,
        explanation: 'Pull Requests provide a review and CI verification gate before merging code.',
      },
      {
        id: 'git-4',
        prompt: 'Which command shows modified and untracked files in your working tree?',
        options: ['git status', 'git init', 'git clone', 'git tag'],
        correctIndex: 0,
        explanation: 'git status reports staged, unstaged, and untracked files.',
      },
      {
        id: 'git-5',
        prompt: 'What happens if you accidentally commit a .env file with a secret key?',
        options: [
          'Anyone with repo access can read it in Git history, so you must rotate the secret immediately',
          'Git automatically encrypts .env files',
          'Deleting it in a later commit erases it from history automatically',
          'Nothing happens',
        ],
        correctIndex: 0,
        explanation: 'Committed secrets remain in Git history; always rotate exposed credentials immediately.',
      },
    ],
  },
  {
    keywords: ['cybersecurity', 'security', 'threat', 'vulnerability', 'siem', 'network', 'incident', 'linux'],
    videoLabel: 'Cyber Security Full Course - 11 Hours (Edureka)',
    videoUrl: 'https://www.youtube.com/watch?v=lpa8uy4DyMo',
    notes: [
      'Apply the CIA triad (Confidentiality, Integrity, Availability) and Principle of Least Privilege to every system.',
      'Hash passwords with a salted memory-hard algorithm (scrypt/argon2/bcrypt) and compare hashes in constant time.',
      'Enforce server-side authorization checks on every protected route—never rely solely on hidden UI tabs.',
    ],
    usefulMaterials: [
      { label: 'OWASP Top 10 Web Security Risks', url: 'https://owasp.org/www-project-top-ten/' },
      { label: 'NIST Cybersecurity Framework', url: 'https://www.nist.gov/cyberframework' },
    ],
    questions: [
      {
        id: 'sec-1',
        prompt: 'What do the three letters in the CIA security triad stand for?',
        options: [
          'Code, Internet, Access',
          'Confidentiality, Integrity, Availability',
          'Control, Inspection, Audit',
          'Cookies, Identity, Authorization',
        ],
        correctIndex: 1,
        explanation: 'Confidentiality, Integrity, and Availability are the three core pillars of information security.',
      },
      {
        id: 'sec-2',
        prompt: 'Why should passwords be salted before hashing?',
        options: [
          'So two users with the same password produce different hashes, defeating rainbow tables',
          'To make passwords shorter',
          'To allow reversing the hash back to plaintext',
          'To speed up network transfer',
        ],
        correctIndex: 0,
        explanation: 'Unique per-password salts prevent precomputed rainbow-table attacks.',
      },
      {
        id: 'sec-3',
        prompt: 'What is Insecure Direct Object Reference (IDOR)?',
        options: [
          'A CSS layout bug',
          'When an API lets a user access another user’s record by changing an ID without an ownership check',
          'A slow database index',
          'A missing favicon',
        ],
        correctIndex: 1,
        explanation: 'IDOR occurs when endpoints fail to verify that the authenticated user owns the requested resource ID.',
      },
      {
        id: 'sec-4',
        prompt: 'What does the Principle of Least Privilege mean?',
        options: [
          'Give every user admin access for convenience',
          'Grant users and services only the minimum permissions required for their task',
          'Disable all login forms',
          'Store tokens in URL query strings',
        ],
        correctIndex: 1,
        explanation: 'Least privilege limits blast radius if an account or service is compromised.',
      },
      {
        id: 'sec-5',
        prompt: 'Why should login endpoints enforce per-account lockout and rate limiting?',
        options: [
          'To slow down and block automated credential-stuffing and brute-force password guessing',
          'To improve SEO ranking',
          'To compress images',
          'To skip password verification',
        ],
        correctIndex: 0,
        explanation: 'Rate limiting and account lockout mitigate brute-force login attempts.',
      },
    ],
  },
  {
    keywords: ['python'],
    videoLabel: 'Learn Python - Full Course for Beginners (freeCodeCamp)',
    videoUrl: 'https://www.youtube.com/watch?v=rfscVS0vtbw',
    notes: [
      'Use clear functions, type hints, and virtual environments (venv) to keep Python projects maintainable.',
      'Choose lists for ordered sequences, dicts for O(1) key-value lookup, and sets for deduplication.',
      'Validate external input and handle exceptions explicitly with try/except.',
    ],
    usefulMaterials: [
      { label: 'Python Official Tutorial', url: 'https://docs.python.org/3/tutorial/' },
      { label: 'CS50P Python Course', url: 'https://cs50.harvard.edu/python/' },
    ],
    questions: [
      {
        id: 'py-1',
        prompt: 'Which Python data structure stores unique, unordered elements with O(1) average membership checks?',
        options: ['list', 'tuple', 'set', 'str'],
        correctIndex: 2,
        explanation: 'A Python set is hash-backed and stores unique elements.',
      },
      {
        id: 'py-2',
        prompt: 'What is the difference between a list and a tuple in Python?',
        options: [
          'Lists are mutable; tuples are immutable',
          'Tuples cannot hold numbers',
          'Lists are always faster than sets for lookup',
          'There is no difference',
        ],
        correctIndex: 0,
        explanation: 'Lists can be modified after creation; tuples are immutable sequences.',
      },
      {
        id: 'py-3',
        prompt: 'Why use a virtual environment (python -m venv) for a Python project?',
        options: [
          'To isolate project package dependencies from system Python packages',
          'To compile Python to CSS',
          'To disable exceptions',
          'To encrypt files',
        ],
        correctIndex: 0,
        explanation: 'Virtual environments prevent version conflicts across projects.',
      },
      {
        id: 'py-4',
        prompt: 'What does with open("data.txt") as f: guarantee?',
        options: [
          'The file is automatically closed when the block exits, even if an exception occurs',
          'The file is uploaded to GitHub',
          'The file is converted to JSON',
          'The file becomes read-only',
        ],
        correctIndex: 0,
        explanation: 'Context managers ensure deterministic resource cleanup.',
      },
      {
        id: 'py-5',
        prompt: 'Which keyword defines a function in Python?',
        options: ['function', 'fn', 'def', 'func'],
        correctIndex: 2,
        explanation: 'Python functions are defined using the def keyword.',
      },
    ],
  },
  {
    keywords: ['c programming', 'algorithms', 'memory', 'data structures', 'cs50', 'flask'],
    videoLabel: 'CS50x Lecture & Section (Harvard CS50)',
    videoUrl: 'https://www.youtube.com/watch?v=KraVJDqv7uo',
    notes: [
      'Break problems down into clear inputs, edge cases, and small helper functions before writing code.',
      'Choose the right data structure: arrays/lists for ordered access, hash maps/sets for O(1) average lookup.',
      'Write unit tests for normal cases, empty inputs, and boundary conditions.',
    ],
    usefulMaterials: [
      { label: 'Harvard CS50x Official Lectures & Notes', url: 'https://cs50.harvard.edu/x/' },
      { label: 'Python Official Tutorial', url: 'https://docs.python.org/3/tutorial/' },
    ],
    questions: [
      {
        id: 'cs-1',
        prompt: 'What is the average time complexity of looking up a key in a hash table / JavaScript Map?',
        options: ['O(n²)', 'O(n)', 'O(log n)', 'O(1)'],
        correctIndex: 3,
        explanation: 'Hash tables provide O(1) average-case key lookup.',
      },
      {
        id: 'cs-2',
        prompt: 'What precondition is required for binary search on a list?',
        options: [
          'The list must be sorted',
          'The list must contain only strings',
          'The list length must be a power of 2',
          'No precondition is required',
        ],
        correctIndex: 0,
        explanation: 'Binary search halves the search space by comparing the middle element in a sorted array.',
      },
      {
        id: 'cs-3',
        prompt: 'Why is input validation important at function and API boundaries?',
        options: [
          'It rejects malformed or out-of-range data early before corrupting state',
          'It makes bundle sizes larger',
          'It disables TypeScript',
          'It replaces unit tests',
        ],
        correctIndex: 0,
        explanation: 'Boundary validation prevents invalid state and security bugs.',
      },
      {
        id: 'cs-4',
        prompt: 'Which data structure follows Last-In, First-Out (LIFO) order?',
        options: ['Queue', 'Stack', 'Hash Table', 'Graph'],
        correctIndex: 1,
        explanation: 'A stack pushes and pops elements from the top in LIFO order.',
      },
      {
        id: 'cs-5',
        prompt: 'What does a unit test verify?',
        options: [
          'That a specific function or module behaves as expected on given inputs',
          'Only CSS colors',
          'DNS propagation',
          'Monitor brightness',
        ],
        correctIndex: 0,
        explanation: 'Unit tests verify individual functions/modules deterministically.',
      },
    ],
  },
];

export function buildWeeklyStudyGuide(
  program: LearningProgram,
  weekPlan: LearningProgramWeek | undefined,
  weekNumber: number,
): WeeklyStudyGuide {
  const weekHaystack = `${weekPlan?.title ?? ''} ${(weekPlan?.focus ?? []).join(' ')}`.toLowerCase();
  const programHaystack = `${program.title} ${program.target_role}`.toLowerCase();

  // Match the specific week's title & focus FIRST so Week 1 (HTML/setup) doesn't get JavaScript notes
  const matched =
    TOPIC_MODULES.find((mod) => mod.keywords.some((kw) => weekHaystack.includes(kw))) ??
    TOPIC_MODULES.find((mod) => mod.keywords.some((kw) => programHaystack.includes(kw))) ??
    TOPIC_MODULES[0]!;

  const officialLessonUrl = weekPlan?.resource_url ?? program.source_url ?? matched.videoUrl;
  const resolvedVideoUrl = weekPlan?.video_url ?? matched.videoUrl;
  const resolvedVideoLabel = matched.videoLabel;

  const focusNotes =
    weekPlan && weekPlan.focus.length > 0
      ? [`Week ${weekNumber} focus: ${weekPlan.focus.join(', ')}.`, ...matched.notes]
      : matched.notes;

  return {
    videoLabel: resolvedVideoLabel,
    videoUrl: resolvedVideoUrl,
    notes: weekPlan?.study_notes ?? focusNotes,
    usefulMaterials: [
      ...(officialLessonUrl !== resolvedVideoUrl
        ? [{ label: 'Official Course Lesson', url: officialLessonUrl }]
        : []),
      ...matched.usefulMaterials,
    ],
    questions: matched.questions,
  };
}
