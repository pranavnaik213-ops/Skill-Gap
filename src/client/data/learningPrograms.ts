import type { LearningProgramWeek } from '../../shared/types.ts';

export const CATALOG_CHECKED_AT = '2026-12-09';

export type LearningProgramCategory =
  | 'Frontend'
  | 'Programming'
  | 'Design & CSS'
  | 'Cloud & IT'
  | 'Data & Analytics'
  | 'Cybersecurity';

export interface CuratedLearningProgram {
  id: string;
  title: string;
  provider: string;
  suggested_target_role: string;
  category: LearningProgramCategory;
  level: string;
  format: string;
  pace: string;
  duration_weeks: number;
  description: string;
  credential_type?: 'Vendor certification' | 'Professional certificate';
  credential_name?: string;
  prerequisite_note?: string;
  recommended_foundation_program_id?: string;
  certification_objectives?: string[];
  access_note: string;
  skills: string[];
  skill_week_map: Record<string, number[]>;
  source_url: string;
  weekly_plan: LearningProgramWeek[];
}

type WeeklyOutline = Omit<LearningProgramWeek, 'week_number'>;

function createWeeklyPlan(outline: WeeklyOutline[]): LearningProgramWeek[] {
  return outline.map((week, index) => ({ ...week, week_number: index + 1 }));
}

export const CURATED_LEARNING_PROGRAMS: CuratedLearningProgram[] = [
  {
    id: 'mdn-front-end',
    title: 'Front-end developer curriculum',
    provider: 'MDN · Mozilla',
    suggested_target_role: 'Front-end developer',
    category: 'Frontend',
    level: 'Beginner',
    format: 'Self-paced curriculum',
    pace: '8-week SkillPath study plan',
    duration_weeks: 8,
    description: 'Build practical foundations in web standards, semantic HTML, CSS, JavaScript, accessibility, and version control.',
    access_note: 'Free curriculum; no credential is listed on the course page.',
    skills: [
      'Web standards & tooling',
      'Semantic HTML',
      'CSS styling',
      'Responsive layout',
      'JavaScript fundamentals',
      'Web accessibility',
      'Git & version control',
    ],
    skill_week_map: {
      'Web standards & tooling': [1, 2, 8],
      'Semantic HTML': [2],
      'CSS styling': [3, 4],
      'Responsive layout': [5],
      'JavaScript fundamentals': [6],
      'Web accessibility': [2, 7],
      'Git & version control': [8],
    },
    source_url: 'https://developer.mozilla.org/en-US/curriculum/',
    weekly_plan: [
      { week_number: 1, title: 'Get set up for the web', focus: ['Learning habits', 'Development environment', 'Browser tools'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/getting-started/environment-setup/' },
      { week_number: 2, title: 'Structure content with HTML', focus: ['Web standards', 'Semantic elements', 'Accessible document structure'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/core/semantic-html/' },
      { week_number: 3, title: 'Style pages with CSS', focus: ['CSS syntax', 'Selectors', 'Core styling'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/core/css-fundamentals/' },
      { week_number: 4, title: 'Typography and visual hierarchy', focus: ['Text styling', 'Fonts', 'Spacing and readability'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/core/css-text-styling/' },
      { week_number: 5, title: 'Build responsive layouts', focus: ['Modern layout', 'Flexible components', 'Responsive design'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/core/css-layout/' },
      { week_number: 6, title: 'Add interactivity with JavaScript', focus: ['Core language', 'Events', 'Browser APIs'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/core/javascript-fundamentals/' },
      { week_number: 7, title: 'Make interfaces accessible', focus: ['Inclusive content', 'Keyboard access', 'Accessible interaction'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/core/accessibility/' },
      { week_number: 8, title: 'Publish and reflect', focus: ['Git basics', 'Version control', 'Polish a small web project'], resource_url: 'https://developer.mozilla.org/en-US/curriculum/core/version-control/' },
    ],
  },
  {
    id: 'cs50-python',
    title: 'CS50’s Introduction to Programming with Python',
    provider: 'Harvard University · CS50',
    suggested_target_role: 'Python developer',
    category: 'Programming',
    level: 'Beginner',
    format: 'OpenCourseWare · lectures & problem sets',
    pace: '10 course weeks + 1 project week · self-paced',
    duration_weeks: 11,
    description: 'A complete Python course with lectures, hands-on problem sets, and a final project. The official course is organized into ten topic weeks.',
    access_note: 'Free course materials; check the provider for optional certificate terms.',
    skills: [
      'Python fundamentals',
      'Functions & control flow',
      'Debugging & unit tests',
      'Libraries & regular expressions',
      'Files & data handling',
      'Object-oriented programming',
    ],
    skill_week_map: {
      'Python fundamentals': [1, 2, 3, 10],
      'Functions & control flow': [1, 2, 3],
      'Debugging & unit tests': [4, 6],
      'Libraries & regular expressions': [5, 8],
      'Files & data handling': [7],
      'Object-oriented programming': [9],
    },
    source_url: 'https://cs50.harvard.edu/python/',
    weekly_plan: [
      { week_number: 1, title: 'Functions, Variables', focus: ['Functions', 'Arguments and return values', 'Variables and types'], resource_url: 'https://cs50.harvard.edu/python/weeks/0/' },
      { week_number: 2, title: 'Conditionals', focus: ['Boolean expressions', 'if / elif / else', 'Input validation'], resource_url: 'https://cs50.harvard.edu/python/weeks/1/' },
      { week_number: 3, title: 'Loops', focus: ['while loops', 'for loops', 'Iteration patterns'], resource_url: 'https://cs50.harvard.edu/python/weeks/2/' },
      { week_number: 4, title: 'Exceptions', focus: ['Runtime errors', 'Exception handling', 'Debugging'], resource_url: 'https://cs50.harvard.edu/python/weeks/3/' },
      { week_number: 5, title: 'Libraries', focus: ['Importing modules', 'Third-party libraries', 'Command-line arguments'], resource_url: 'https://cs50.harvard.edu/python/weeks/4/' },
      { week_number: 6, title: 'Unit Tests', focus: ['Test cases', 'Assertions', 'Test-driven debugging'], resource_url: 'https://cs50.harvard.edu/python/weeks/5/' },
      { week_number: 7, title: 'File I/O', focus: ['Reading files', 'Writing files', 'Working with structured data'], resource_url: 'https://cs50.harvard.edu/python/weeks/6/' },
      { week_number: 8, title: 'Regular Expressions', focus: ['Patterns', 'Matching and extracting text', 'Input validation'], resource_url: 'https://cs50.harvard.edu/python/weeks/7/' },
      { week_number: 9, title: 'Object-Oriented Programming', focus: ['Classes and objects', 'Methods', 'Encapsulation'], resource_url: 'https://cs50.harvard.edu/python/weeks/8/' },
      { week_number: 10, title: 'Et Cetera', focus: ['Explore additional Python topics', 'Consolidate course concepts'], resource_url: 'https://cs50.harvard.edu/python/weeks/9/' },
      { week_number: 11, title: 'Final project', focus: ['Plan and build a Python project', 'Demonstrate course concepts'], resource_url: 'https://cs50.harvard.edu/python/project/' },
    ],
  },
  {
    id: 'webdev-css',
    title: 'Learn CSS',
    provider: 'web.dev · Google Chrome',
    suggested_target_role: 'CSS-focused front-end developer',
    category: 'Design & CSS',
    level: 'Beginner to advanced',
    format: 'Free online modules & interactive demos',
    pace: '6-week SkillPath study plan',
    duration_weeks: 6,
    description: 'A practical CSS course covering the cascade, selectors, box model, color, sizing, layout, Flexbox, and Grid.',
    access_note: 'Free course modules and interactive demos.',
    skills: [
      'CSS selectors & cascade',
      'Box model & sizing',
      'Color & typography',
      'Responsive layout',
      'Flexbox',
      'CSS Grid',
    ],
    skill_week_map: {
      'CSS selectors & cascade': [1],
      'Box model & sizing': [2],
      'Color & typography': [3],
      'Responsive layout': [4],
      Flexbox: [5],
      'CSS Grid': [6],
    },
    source_url: 'https://web.dev/learn/css/',
    weekly_plan: [
      { week_number: 1, title: 'Selectors and the cascade', focus: ['Selectors', 'Nesting', 'Specificity and inheritance'], resource_url: 'https://web.dev/learn/css/' },
      { week_number: 2, title: 'The box model', focus: ['Box sizing', 'Spacing', 'Sizing units'], resource_url: 'https://web.dev/learn/css/' },
      { week_number: 3, title: 'Color and typography', focus: ['Color values', 'Text styling', 'Readable interfaces'], resource_url: 'https://web.dev/learn/css/' },
      { week_number: 4, title: 'Choose the right layout', focus: ['Layout primitives', 'Positioning', 'Responsive patterns'], resource_url: 'https://web.dev/learn/css/' },
      { week_number: 5, title: 'One-dimensional layouts with Flexbox', focus: ['Alignment', 'Wrapping', 'Component layouts'], resource_url: 'https://web.dev/learn/css/' },
      { week_number: 6, title: 'Two-dimensional layouts with Grid', focus: ['Grid tracks', 'Rows and columns', 'Combine Grid and Flexbox'], resource_url: 'https://web.dev/learn/css/' },
    ],
  },
  {
    id: 'microsoft-azure-fundamentals',
    title: 'Azure Fundamentals (AZ-900) certification preparation',
    provider: 'Microsoft Learn',
    suggested_target_role: 'Cloud support associate',
    category: 'Cloud & IT',
    level: 'Beginner',
    format: 'Official Microsoft Learn paths',
    pace: '4-week SkillPath exam-preparation plan',
    duration_weeks: 4,
    description: 'Prepare for AZ-900 with Microsoft Learn paths covering cloud concepts, Azure architecture and services, and management and governance.',
    credential_type: 'Vendor certification',
    credential_name: 'Microsoft Certified: Azure Fundamentals (AZ-900)',
    prerequisite_note: 'No formal prerequisites; familiarity with basic IT terms and cloud concepts can help.',
    certification_objectives: [
      'Describe cloud concepts',
      'Describe Azure architecture and services',
      'Describe Azure management and governance',
    ],
    access_note: 'Microsoft Learn preparation is free. The proctored exam is paid; its price varies by country or region.',
    skills: ['Cloud concepts', 'Azure architecture', 'Azure services', 'Cloud management & governance'],
    skill_week_map: {
      'Cloud concepts': [1],
      'Azure architecture': [2],
      'Azure services': [2, 3],
      'Cloud management & governance': [4],
    },
    source_url: 'https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/',
    weekly_plan: createWeeklyPlan([
      { title: 'Describe cloud concepts', focus: ['Cloud computing concepts', 'Cloud service types', 'Shared responsibility'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/microsoft-azure-fundamentals-describe-cloud-concepts/' },
      { title: 'Describe Azure architecture', focus: ['Azure regions and availability', 'Subscriptions and resource groups', 'Azure architecture components'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/azure-fundamentals-describe-azure-architecture-services/' },
      { title: 'Describe Azure services', focus: ['Compute services', 'Networking services', 'Storage services'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/azure-fundamentals-describe-azure-architecture-services/' },
      { title: 'Management, governance and exam review', focus: ['Cost management', 'Governance and compliance', 'Review the AZ-900 exam objectives'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/describe-azure-management-governance/' },
    ]),
  },
  {
    id: 'microsoft-power-bi-data-analyst',
    title: 'Power BI Data Analyst (PL-300) certification preparation',
    provider: 'Microsoft Learn',
    suggested_target_role: 'Power BI data analyst',
    category: 'Data & Analytics',
    level: 'Intermediate',
    format: 'Official Microsoft Learn paths',
    pace: '6-week SkillPath exam-preparation plan',
    duration_weeks: 6,
    description: 'Prepare for PL-300 through Microsoft Learn content on preparing and modeling data, effective reports, and managing and securing Power BI.',
    credential_type: 'Vendor certification',
    credential_name: 'Microsoft Certified: Power BI Data Analyst Associate (PL-300)',
    prerequisite_note: 'Some familiarity with Power BI Desktop and basic data analysis is helpful.',
    recommended_foundation_program_id: 'google-data-analytics-certificate',
    certification_objectives: [
      'Prepare the data',
      'Model the data',
      'Visualize and analyze the data',
      'Manage and secure Power BI',
    ],
    access_note: 'Microsoft Learn preparation is free. The proctored exam is paid, pricing varies by region, and the credential requires renewal.',
    skills: ['Power Query data preparation', 'Power BI data modeling', 'DAX calculations', 'Data visualization', 'Power BI administration & security'],
    skill_week_map: {
      'Power Query data preparation': [1, 2],
      'Power BI data modeling': [3],
      'DAX calculations': [3, 4],
      'Data visualization': [4, 5],
      'Power BI administration & security': [6],
    },
    source_url: 'https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/',
    weekly_plan: createWeeklyPlan([
      { title: 'Get data in Power BI', focus: ['Connect to data sources', 'Choose storage and connectivity', 'Identify import issues'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/prepare-data-power-bi/' },
      { title: 'Clean, transform and load data', focus: ['Profile data', 'Clean and transform with Power Query', 'Load prepared data'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/prepare-data-power-bi/' },
      { title: 'Model data with Power BI', focus: ['Configure a semantic model', 'Create relationships', 'Shape model structure'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/model-data-power-bi/' },
      { title: 'Use calculations and analyze data', focus: ['Write DAX calculations', 'Analyze model data', 'Check calculation results'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/model-data-power-bi/' },
      { title: 'Design effective reports', focus: ['Scope report requirements', 'Build clear visualizations', 'Use data storytelling'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/power-bi-effective/' },
      { title: 'Manage, secure and review Power BI', focus: ['Manage workspaces and semantic models', 'Apply security practices', 'Review PL-300 exam objectives'], resource_url: 'https://learn.microsoft.com/en-us/training/paths/manage-secure-power-bi/' },
    ]),
  },
  {
    id: 'google-data-analytics-certificate',
    title: 'Google Data Analytics Professional Certificate',
    provider: 'Google · Coursera',
    suggested_target_role: 'Data analyst',
    category: 'Data & Analytics',
    level: 'Beginner',
    format: '9-course professional certificate series',
    pace: '24-week SkillPath plan · provider estimate: about 6 months',
    duration_weeks: 24,
    description: 'Build entry-level analytics skills with Google’s course series in data preparation, analysis, visualization, Python and a case-study capstone.',
    credential_type: 'Professional certificate',
    credential_name: 'Google Data Analytics Professional Certificate',
    prerequisite_note: 'No prior experience is required, according to the provider.',
    access_note: 'Coursera enrollment and certificate pricing vary by region; verify current options and certificate requirements with the provider.',
    skills: ['Data analytics foundations', 'Data cleaning & preparation', 'Spreadsheet and SQL analysis', 'Data visualization & storytelling', 'Python data analysis', 'Analytics case-study portfolio'],
    skill_week_map: {
      'Data analytics foundations': [1, 2, 3, 4],
      'Data cleaning & preparation': [5, 6, 7, 8],
      'Spreadsheet and SQL analysis': [9, 10, 11, 12],
      'Data visualization & storytelling': [13, 14, 15, 16],
      'Python data analysis': [17, 18, 19, 20],
      'Analytics case-study portfolio': [21, 22, 23, 24],
    },
    source_url: 'https://www.coursera.org/professional-certificates/google-data-analytics',
    weekly_plan: createWeeklyPlan([
      { title: 'Foundations: Data, Data, Everywhere', focus: ['Explore the data analytics process', 'Identify common analytics tasks', 'Review the analyst workflow'], resource_url: 'https://www.coursera.org/learn/foundations-data?specialization=google-data-analytics' },
      { title: 'Foundations: Data, Data, Everywhere', focus: ['Understand the data ecosystem', 'Connect data work to business questions', 'Reflect on data ethics'], resource_url: 'https://www.coursera.org/learn/foundations-data?specialization=google-data-analytics' },
      { title: 'Ask Questions to Make Data-Driven Decisions', focus: ['Frame a business problem', 'Identify stakeholders', 'Define the decision to support'], resource_url: 'https://www.coursera.org/learn/ask-questions-make-decisions?specialization=google-data-analytics' },
      { title: 'Ask Questions to Make Data-Driven Decisions', focus: ['Practice effective questions', 'Set measurable objectives', 'Communicate requirements'], resource_url: 'https://www.coursera.org/learn/ask-questions-make-decisions?specialization=google-data-analytics' },
      { title: 'Prepare Data for Exploration', focus: ['Identify data types and sources', 'Plan data collection', 'Organize a dataset for analysis'], resource_url: 'https://www.coursera.org/learn/data-preparation?specialization=google-data-analytics' },
      { title: 'Prepare Data for Exploration', focus: ['Consider data integrity', 'Organize data for exploration', 'Document preparation choices'], resource_url: 'https://www.coursera.org/learn/data-preparation?specialization=google-data-analytics' },
      { title: 'Process Data from Dirty to Clean', focus: ['Identify data quality issues', 'Clean and transform data', 'Keep a record of changes'], resource_url: 'https://www.coursera.org/learn/process-data?specialization=google-data-analytics' },
      { title: 'Process Data from Dirty to Clean', focus: ['Check cleaned data', 'Use spreadsheets and SQL in data work', 'Document data-cleaning decisions'], resource_url: 'https://www.coursera.org/learn/process-data?specialization=google-data-analytics' },
      { title: 'Analyze Data to Answer Questions', focus: ['Use spreadsheet formulas', 'Organize and calculate data', 'Connect analysis to a question'], resource_url: 'https://www.coursera.org/learn/analyze-data?specialization=google-data-analytics' },
      { title: 'Analyze Data to Answer Questions', focus: ['Query data with SQL', 'Explore patterns in a dataset', 'Check the analysis against the question'], resource_url: 'https://www.coursera.org/learn/analyze-data?specialization=google-data-analytics' },
      { title: 'Analyze Data to Answer Questions', focus: ['Compare analytical findings', 'Interpret results cautiously', 'Prepare findings for communication'], resource_url: 'https://www.coursera.org/learn/analyze-data?specialization=google-data-analytics' },
      { title: 'Analyze Data to Answer Questions', focus: ['Complete a guided analysis', 'Validate conclusions', 'Record limitations and assumptions'], resource_url: 'https://www.coursera.org/learn/analyze-data?specialization=google-data-analytics' },
      { title: 'Share Data Through the Art of Visualization', focus: ['Choose a visual for a question', 'Review chart readability', 'Avoid misleading visual encodings'], resource_url: 'https://www.coursera.org/learn/visualize-data?specialization=google-data-analytics' },
      { title: 'Share Data Through the Art of Visualization', focus: ['Build a data visualization', 'Explore dashboard presentation', 'Connect visuals to audience needs'], resource_url: 'https://www.coursera.org/learn/visualize-data?specialization=google-data-analytics' },
      { title: 'Share Data Through the Art of Visualization', focus: ['Structure a data story', 'Present evidence and findings', 'Revise a visualization for clarity'], resource_url: 'https://www.coursera.org/learn/visualize-data?specialization=google-data-analytics' },
      { title: 'Share Data Through the Art of Visualization', focus: ['Complete a visualization exercise', 'Explain a finding with evidence', 'Review accessibility and context'], resource_url: 'https://www.coursera.org/learn/visualize-data?specialization=google-data-analytics' },
      { title: 'Introduction to Data Analysis Using Python', focus: ['Set up the course coding environment', 'Read Python examples', 'Practice basic Python syntax'], resource_url: 'https://www.coursera.org/learn/introduction-to-data-analysis-using-python?specialization=google-data-analytics' },
      { title: 'Introduction to Data Analysis Using Python', focus: ['Load and inspect a dataset', 'Work with data structures', 'Trace a small analysis'], resource_url: 'https://www.coursera.org/learn/introduction-to-data-analysis-using-python?specialization=google-data-analytics' },
      { title: 'Introduction to Data Analysis Using Python', focus: ['Apply Python to data preparation', 'Explore data with code', 'Check outputs against source data'], resource_url: 'https://www.coursera.org/learn/introduction-to-data-analysis-using-python?specialization=google-data-analytics' },
      { title: 'Introduction to Data Analysis Using Python', focus: ['Complete a Python analysis exercise', 'Explain the results', 'Save reproducible work'], resource_url: 'https://www.coursera.org/learn/introduction-to-data-analysis-using-python?specialization=google-data-analytics' },
      { title: 'Google Data Analytics Capstone: Complete a Case Study', focus: ['Choose a case-study question', 'Plan the analysis steps', 'Identify the required data'], resource_url: 'https://www.coursera.org/learn/google-data-analytics-capstone?specialization=google-data-analytics' },
      { title: 'Google Data Analytics Capstone: Complete a Case Study', focus: ['Prepare and analyze case-study data', 'Document findings', 'Check evidence and limitations'], resource_url: 'https://www.coursera.org/learn/google-data-analytics-capstone?specialization=google-data-analytics' },
      { title: 'Google Data Analytics Capstone: Complete a Case Study', focus: ['Create a case-study presentation', 'Polish portfolio artifacts', 'Review the certificate course requirements'], resource_url: 'https://www.coursera.org/learn/google-data-analytics-capstone?specialization=google-data-analytics' },
      { title: 'Accelerate Your Job Search with AI', focus: ['Review career-search guidance', 'Describe your analytics project accurately', 'Check provider requirements for earning the certificate'], resource_url: 'https://www.coursera.org/learn/accelerate-your-job-search-with-ai?specialization=google-data-analytics' },
    ]),
  },
  {
    id: 'google-cybersecurity-certificate',
    title: 'Google Cybersecurity Professional Certificate',
    provider: 'Google · Coursera',
    suggested_target_role: 'Cybersecurity analyst',
    category: 'Cybersecurity',
    level: 'Beginner',
    format: '9-course professional certificate series',
    pace: '24-week SkillPath plan · provider estimate: about 6 months',
    duration_weeks: 24,
    description: 'Build cybersecurity foundations through Google’s course series in security risks, networking, Linux, SQL, threat response and Python automation. It can help prepare for CompTIA Security+, whose exam is separate.',
    credential_type: 'Professional certificate',
    credential_name: 'Google Cybersecurity Professional Certificate',
    prerequisite_note: 'No prior experience is required, according to the provider.',
    access_note: 'Coursera enrollment and certificate pricing vary by region. CompTIA Security+ is a separate certification and exam fee; it is not included.',
    skills: ['Cybersecurity foundations & risk', 'Network security', 'Linux and SQL', 'Threats & vulnerability management', 'Security monitoring & incident response', 'Python security automation', 'Security operations & career readiness'],
    skill_week_map: {
      'Cybersecurity foundations & risk': [1, 2, 3, 4],
      'Network security': [5, 6, 7],
      'Linux and SQL': [8, 9, 10],
      'Threats & vulnerability management': [11, 12, 13],
      'Security monitoring & incident response': [14, 15, 16],
      'Python security automation': [17, 18, 19, 20],
      'Security operations & career readiness': [21, 22, 23, 24],
    },
    source_url: 'https://www.coursera.org/professional-certificates/google-cybersecurity',
    weekly_plan: createWeeklyPlan([
      { title: 'Foundations of Cybersecurity', focus: ['Define core cybersecurity concepts', 'Understand confidentiality, integrity and availability', 'Review the security analyst role'], resource_url: 'https://www.coursera.org/learn/foundations-of-cybersecurity?specialization=google-cybersecurity' },
      { title: 'Foundations of Cybersecurity', focus: ['Explore security frameworks', 'Identify common security responsibilities', 'Review foundational security practices'], resource_url: 'https://www.coursera.org/learn/foundations-of-cybersecurity?specialization=google-cybersecurity' },
      { title: 'Play It Safe: Manage Security Risks', focus: ['Identify organizational risks', 'Review security controls', 'Understand risk management practices'], resource_url: 'https://www.coursera.org/learn/manage-security-risks?specialization=google-cybersecurity' },
      { title: 'Play It Safe: Manage Security Risks', focus: ['Assess common threats and vulnerabilities', 'Prioritize risk response', 'Document risk decisions'], resource_url: 'https://www.coursera.org/learn/manage-security-risks?specialization=google-cybersecurity' },
      { title: 'Connect and Protect: Networks and Network Security', focus: ['Review network architecture', 'Identify common network protocols', 'Understand how devices connect'], resource_url: 'https://www.coursera.org/learn/networks-and-network-security?specialization=google-cybersecurity' },
      { title: 'Connect and Protect: Networks and Network Security', focus: ['Explore network security controls', 'Identify common network threats', 'Review secure network practices'], resource_url: 'https://www.coursera.org/learn/networks-and-network-security?specialization=google-cybersecurity' },
      { title: 'Connect and Protect: Networks and Network Security', focus: ['Apply network concepts to a scenario', 'Review network protection choices', 'Summarize key protocol concepts'], resource_url: 'https://www.coursera.org/learn/networks-and-network-security?specialization=google-cybersecurity' },
      { title: 'Tools of the Trade: Linux and SQL', focus: ['Navigate a Linux environment', 'Use common command-line commands', 'Review file-system structure'], resource_url: 'https://www.coursera.org/learn/linux-and-sql?specialization=google-cybersecurity' },
      { title: 'Tools of the Trade: Linux and SQL', focus: ['Inspect permissions and files', 'Understand logs and system data', 'Practice safe command-line workflows'], resource_url: 'https://www.coursera.org/learn/linux-and-sql?specialization=google-cybersecurity' },
      { title: 'Tools of the Trade: Linux and SQL', focus: ['Write basic SQL queries', 'Filter and retrieve records', 'Use queries to examine security data'], resource_url: 'https://www.coursera.org/learn/linux-and-sql?specialization=google-cybersecurity' },
      { title: 'Assets, Threats, and Vulnerabilities', focus: ['Identify and classify assets', 'Review threat actors and attack surfaces', 'Understand vulnerability assessments'], resource_url: 'https://www.coursera.org/learn/assets-threats-and-vulnerabilities?specialization=google-cybersecurity' },
      { title: 'Assets, Threats, and Vulnerabilities', focus: ['Recognize common attack vectors', 'Explore threat modeling', 'Assess potential security impact'], resource_url: 'https://www.coursera.org/learn/assets-threats-and-vulnerabilities?specialization=google-cybersecurity' },
      { title: 'Assets, Threats, and Vulnerabilities', focus: ['Review vulnerability management', 'Select mitigation measures', 'Explain hardening practices'], resource_url: 'https://www.coursera.org/learn/assets-threats-and-vulnerabilities?specialization=google-cybersecurity' },
      { title: 'Sound the Alarm: Detection and Response', focus: ['Understand security monitoring', 'Review SIEM concepts', 'Recognize indicators in security data'], resource_url: 'https://www.coursera.org/learn/detection-and-response?specialization=google-cybersecurity' },
      { title: 'Sound the Alarm: Detection and Response', focus: ['Review alert triage', 'Understand incident response steps', 'Document investigation evidence'], resource_url: 'https://www.coursera.org/learn/detection-and-response?specialization=google-cybersecurity' },
      { title: 'Sound the Alarm: Detection and Response', focus: ['Explore IDS and response concepts', 'Practice interpreting a scenario', 'Summarize lessons from an incident'], resource_url: 'https://www.coursera.org/learn/detection-and-response?specialization=google-cybersecurity' },
      { title: 'Automate Cybersecurity Tasks with Python', focus: ['Review Python foundations', 'Read and trace simple scripts', 'Identify automation opportunities'], resource_url: 'https://www.coursera.org/learn/automate-cybersecurity-tasks-with-python?specialization=google-cybersecurity' },
      { title: 'Automate Cybersecurity Tasks with Python', focus: ['Use variables and control flow', 'Work with strings and data', 'Practice script debugging'], resource_url: 'https://www.coursera.org/learn/automate-cybersecurity-tasks-with-python?specialization=google-cybersecurity' },
      { title: 'Automate Cybersecurity Tasks with Python', focus: ['Apply Python to security tasks', 'Process log or incident data', 'Review script outputs'], resource_url: 'https://www.coursera.org/learn/automate-cybersecurity-tasks-with-python?specialization=google-cybersecurity' },
      { title: 'Automate Cybersecurity Tasks with Python', focus: ['Complete a guided automation exercise', 'Explain script behavior', 'Document safe use and limitations'], resource_url: 'https://www.coursera.org/learn/automate-cybersecurity-tasks-with-python?specialization=google-cybersecurity' },
      { title: 'Put It to Work: Prepare for Cybersecurity Jobs', focus: ['Review course projects', 'Describe security work clearly', 'Explore entry-level cybersecurity roles'], resource_url: 'https://www.coursera.org/learn/prepare-for-cybersecurity-jobs?specialization=google-cybersecurity' },
      { title: 'Put It to Work: Prepare for Cybersecurity Jobs', focus: ['Organize project evidence', 'Practice communicating findings', 'Review certificate completion requirements'], resource_url: 'https://www.coursera.org/learn/prepare-for-cybersecurity-jobs?specialization=google-cybersecurity' },
      { title: 'Cybersecurity portfolio and review', focus: ['Revisit network and incident-response topics', 'Polish a course project', 'Identify knowledge gaps for further study'], resource_url: 'https://www.coursera.org/professional-certificates/google-cybersecurity' },
      { title: 'Accelerate Your Job Search with AI', focus: ['Review career-search guidance', 'Describe course projects accurately', 'Check provider requirements for earning the certificate'], resource_url: 'https://www.coursera.org/learn/accelerate-your-job-search-with-ai?specialization=google-cybersecurity' },
    ]),
  },
];
