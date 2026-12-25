const crypto = require('crypto');

// 215+ canonical tech skills dictionary
const TECH_SKILL_DICTIONARY = [
  // Programming Languages
  'Python', 'C++', 'Java', 'JavaScript', 'TypeScript', 'Go', 'Golang', 'Rust',
  'C#', 'Kotlin', 'Swift', 'Scala', 'Ruby', 'PHP', 'R', 'MATLAB', 'Bash', 'Shell',
  'SQL', 'HTML', 'CSS', 'Solidity', 'Dart', 'Lua', 'Perl', 'Haskell', 'OCaml',

  // AI / ML / Deep Learning / GenAI
  'Machine Learning', 'Deep Learning', 'Generative AI', 'LLM', 'LLMs', 'RAG',
  'LangChain', 'LangGraph', 'LlamaIndex', 'PyTorch', 'TensorFlow', 'Keras',
  'JAX', 'Scikit-learn', 'XGBoost', 'LightGBM', 'CatBoost', 'NumPy', 'Pandas',
  'SciPy', 'Matplotlib', 'Seaborn', 'Transformers', 'Hugging Face', 'OpenAI',
  'Anthropic', 'Claude', 'GPT-4', 'vLLM', 'Ollama', 'LoRA', 'QLoRA', 'Fine-Tuning',
  'Prompt Engineering', 'Agentic AI', 'Multi-Agent Systems', 'MCP', 'NLP',
  'Natural Language Processing', 'Computer Vision', 'OpenCV', 'YOLOv8', 'YOLO',
  'Diffusion Models', 'Stable Diffusion', 'Reinforcement Learning', 'RLHF',
  'Neural Networks', 'CNN', 'RNN', 'LSTM', 'GAN', 'GNN', 'Graph Neural Networks',
  'Time Series', 'Recommendation Systems', 'Anomaly Detection', 'Feature Engineering',
  'MLOps', 'MLflow', 'Kubeflow', 'Weights & Biases', 'WandB', 'ONNX', 'TensorRT',
  'CUDA', 'Triton', 'Ray', 'Dask', 'FAISS', 'Pinecone', 'Milvus', 'Weaviate',
  'ChromaDB', 'Qdrant', 'Pgvector', 'Vector Database', 'Embeddings',
  'Speech Recognition', 'ASR', 'TTS', 'Multimodal AI', 'ArcFace', 'DeepFace',

  // Backend & Web Frameworks
  'Node.js', 'Express', 'Express.js', 'FastAPI', 'Flask', 'Django', 'Spring Boot',
  'Spring', 'ASP.NET', '.NET', 'NestJS', 'Next.js', 'Nuxt.js', 'Ruby on Rails',
  'Laravel', 'Gin', 'Fiber', 'Actix', 'GraphQL', 'REST API', 'gRPC', 'tRPC',
  'WebSockets', 'Socket.io', 'Microservices', 'Event-Driven Architecture',
  'Serverless', 'OAuth', 'JWT', 'Webhooks', 'OpenAPI', 'Swagger',

  // Frontend & Mobile
  'React', 'React.js', 'Redux', 'Zustand', 'Vue.js', 'Angular', 'Svelte',
  'Tailwind CSS', 'Material UI', 'Bootstrap', 'Three.js', 'WebGL', 'D3.js',
  'React Native', 'Flutter', 'Android', 'iOS', 'Vite', 'Webpack', 'Babel',
  'PWA', 'Figma',

  // Databases & Data Engineering
  'MongoDB', 'PostgreSQL', 'MySQL', 'SQLite', 'Redis', 'Memcached', 'Cassandra',
  'DynamoDB', 'CosmosDB', 'Neo4j', 'CockroachDB', 'MariaDB', 'Oracle DB',
  'Elasticsearch', 'OpenSearch', 'Snowflake', 'BigQuery', 'Redshift', 'Databricks',
  'Apache Spark', 'PySpark', 'Hadoop', 'Apache Kafka', 'RabbitMQ', 'Celery',
  'Apache Airflow', 'dbt', 'Apache Flink', 'Presto', 'Trino', 'ClickHouse',
  'ETL', 'Data Warehousing', 'Data Pipelines', 'Prisma', 'Mongoose', 'Hibernate',
  'SQLAlchemy',

  // Cloud, DevOps & Infrastructure
  'AWS', 'Azure', 'GCP', 'Google Cloud', 'Docker', 'Kubernetes', 'Helm',
  'Terraform', 'Ansible', 'Jenkins', 'GitHub Actions', 'GitLab CI', 'CircleCI',
  'CI/CD', 'Linux', 'Unix', 'Nginx', 'Apache', 'Cloudflare', 'Vercel', 'Netlify',
  'Prometheus', 'Grafana', 'Datadog', 'New Relic', 'ELK Stack', 'Splunk',
  'Istio', 'Envoy', 'AWS Lambda', 'ECS', 'EKS', 'S3', 'EC2', 'IAM',

  // Core CS, Systems & Quant
  'Data Structures', 'Algorithms', 'System Design', 'Distributed Systems',
  'Low Latency', 'High Frequency Trading', 'Concurrency', 'Multithreading',
  'Operating Systems', 'Computer Networks', 'TCP/IP', 'Compilers', 'Cryptography',
  'Blockchain', 'Web3', 'Cybersecurity', 'Statistics', 'Probability',
  'Linear Algebra', 'Quantitative Research', 'Stochastic Calculus', 'Optimization',
  'Git', 'Agile', 'Scrum', 'Unit Testing', 'Jest', 'Pytest', 'Selenium',
  'Playwright', 'Cypress'
];

// Verified ATS board tokens (mirror of KNOWN_BOARDS in job-agent/src/agents/career_discovery.py)
const KNOWN_BOARDS = {
  'coinbase': { platform: 'greenhouse', boardToken: 'coinbase' },
  'stripe': { platform: 'greenhouse', boardToken: 'stripe' },
  'twilio': { platform: 'greenhouse', boardToken: 'twilio' },
  'databricks': { platform: 'greenhouse', boardToken: 'databricks' },
  'cloudflare': { platform: 'greenhouse', boardToken: 'cloudflare' },
  'mongodb': { platform: 'greenhouse', boardToken: 'mongodb' },
  'zscaler': { platform: 'greenhouse', boardToken: 'zscaler' },
  'snowflake': { platform: 'ashby', boardToken: 'snowflake' },
  'rubrik': { platform: 'greenhouse', boardToken: 'rubrik' },
  'datadog': { platform: 'greenhouse', boardToken: 'datadog' },
  'airbnb': { platform: 'greenhouse', boardToken: 'airbnb' },
  'jane street': { platform: 'greenhouse', boardToken: 'janestreet' },
  'graviton research capital': { platform: 'greenhouse', boardToken: 'gravitonresearchcapital' },
  'jump trading': { platform: 'greenhouse', boardToken: 'jumptrading' },
  'squarepoint capital': { platform: 'greenhouse', boardToken: 'squarepointcapital' },
  'tower research capital': { platform: 'greenhouse', boardToken: 'towerresearchcapital' },
  'worldquant': { platform: 'greenhouse', boardToken: 'worldquant' },
  'inmobi': { platform: 'greenhouse', boardToken: 'inmobi' },
  'bloomreach': { platform: 'greenhouse', boardToken: 'bloomreach' },
  'dialpad': { platform: 'greenhouse', boardToken: 'dialpad' },
  'druva': { platform: 'greenhouse', boardToken: 'druva' },
  'celigo': { platform: 'greenhouse', boardToken: 'celigo' },
  'netradyne': { platform: 'greenhouse', boardToken: 'netradyne' },
  'groww': { platform: 'greenhouse', boardToken: 'groww' },
  'glance': { platform: 'greenhouse', boardToken: 'glance' },
  'slice': { platform: 'greenhouse', boardToken: 'slice' },
  'yugabyte': { platform: 'greenhouse', boardToken: 'yugabyte' },
  'commerceiq': { platform: 'greenhouse', boardToken: 'commerceiq' },
  'contentstack': { platform: 'greenhouse', boardToken: 'contentstack' },
  'porter': { platform: 'greenhouse', boardToken: 'porter' },
  'mercari': { platform: 'greenhouse', boardToken: 'mercari' },
  'sumo logic': { platform: 'greenhouse', boardToken: 'sumologic' },
  'motive': { platform: 'greenhouse', boardToken: 'motive' },
  'commvault': { platform: 'greenhouse', boardToken: 'commvault' },
  'nk securities': { platform: 'greenhouse', boardToken: 'nksecuritiesresearch' },
  'razorpay': { platform: 'greenhouse', boardToken: 'razorpaysoftwareprivatelimited' },
  'alphasense': { platform: 'greenhouse', boardToken: 'alphasense' },
  'okta': { platform: 'greenhouse', boardToken: 'okta' },
  'pure storage': { platform: 'greenhouse', boardToken: 'purestorage' },
  'bitgo': { platform: 'greenhouse', boardToken: 'bitgo' },
  'new relic': { platform: 'greenhouse', boardToken: 'newrelic' },
  'celonis': { platform: 'greenhouse', boardToken: 'celonis' },
  'gitlab': { platform: 'greenhouse', boardToken: 'gitlab' },
  'harness': { platform: 'greenhouse', boardToken: 'harnessinc' },
  'dremio': { platform: 'greenhouse', boardToken: 'dremio' },
  'hudson river trading': { platform: 'greenhouse', boardToken: 'wehrtyou' },
  'imc': { platform: 'greenhouse', boardToken: 'imc' },
  'quizizz': { platform: 'lever', boardToken: 'Wayground' },
  'greenlight': { platform: 'lever', boardToken: 'greenlight' },
  'alphonso': { platform: 'ashby', boardToken: 'lgads' },
  'bidgely': { platform: 'ashby', boardToken: 'bidgely-inc' },
  'bosch global software technologies': { platform: 'smartrecruiters', boardToken: 'BoschGroup' },
  'sixt r&d': { platform: 'smartrecruiters', boardToken: 'Sixt' },
  'meesho': { platform: 'lever', boardToken: 'meesho' },
  'cred': { platform: 'lever', boardToken: 'cred' },
  'hotstar': { platform: 'lever', boardToken: 'hotstar' },
  'mindtickle': { platform: 'lever', boardToken: 'mindtickle' },
  'epifi (fi money)': { platform: 'lever', boardToken: 'epifi' },
  'pocketfm': { platform: 'lever', boardToken: 'pocketfm' },
  'paytm': { platform: 'lever', boardToken: 'paytm' },
  'shopify': { platform: 'lever', boardToken: 'shopify' },
  'quora': { platform: 'lever', boardToken: 'quora' },
  'uipath': { platform: 'ashby', boardToken: 'uipath' },
  'tekion': { platform: 'ashby', boardToken: 'tekion' },
  'confluent': { platform: 'ashby', boardToken: 'confluent' },
  'atlan': { platform: 'ashby', boardToken: 'atlan' },
  'verint': { platform: 'ashby', boardToken: 'verint' },
  'servicenow': { platform: 'smartrecruiters', boardToken: 'servicenow' },
  'swiggy': { platform: 'smartrecruiters', boardToken: 'swiggy' },
  'grab': { platform: 'smartrecruiters', boardToken: 'grab' },
  'western digital': { platform: 'smartrecruiters', boardToken: 'westerndigital' },
  'sembly': { platform: 'smartrecruiters', boardToken: 'sembly' },
  'cars24': { platform: 'smartrecruiters', boardToken: 'cars24' },
  'walmart global tech': { platform: 'workday', boardToken: 'walmart' },
  'walmart': { platform: 'workday', boardToken: 'walmart' },
  'accenture': { platform: 'workday', boardToken: 'accenture' }
};

function classifyRoleType(title = '', employmentType = '', description = '') {
  const combined = `${title} ${employmentType}`.trim();
  const internRegex = /\b(intern|internship|co-op|coop|trainee|apprentice|summer|winter)\b/i;
  if (internRegex.test(combined)) {
    return 'Internship';
  }
  if (description && /\b(internship stipend|monthly stipend|summer intern|winter intern|6-month internship)\b/i.test(description)) {
    return 'Internship';
  }
  return 'Full-Time';
}

function classifyWorkMode(location = '', title = '', description = '') {
  const blob = `${location} ${title} ${description.slice(0, 600)}`.toLowerCase();
  if (/\b(remote|work from home|wfh|anywhere)\b/.test(blob)) {
    return 'Remote';
  }
  if (/\b(hybrid|flexible work)\b/.test(blob)) {
    return 'Hybrid';
  }
  return 'Onsite';
}

function detectPlatformAndToken(url = '', companyName = '') {
  const cleanName = (companyName || '').trim().toLowerCase();
  if (cleanName && KNOWN_BOARDS[cleanName]) {
    return KNOWN_BOARDS[cleanName];
  }

  const u = (url || '').toLowerCase();
  if (!u) {
    return { platform: 'unknown', boardToken: '' };
  }

  if (u.includes('greenhouse.io')) {
    const m = u.match(/(?:boards(?:-api)?\.greenhouse\.io\/(?:v1\/boards\/)?|job-boards(?:\.eu)?\.greenhouse\.io\/)([a-z0-9_-]+)/i);
    return { platform: 'greenhouse', boardToken: m ? m[1] : '' };
  }
  if (u.includes('lever.co')) {
    const m = u.match(/lever\.co\/(?:v0\/postings\/)?([a-z0-9_-]+)/i);
    return { platform: 'lever', boardToken: m ? m[1] : '' };
  }
  if (u.includes('ashbyhq.com')) {
    const m = u.match(/ashbyhq\.com\/(?:posting-api\/job-board\/)?([a-z0-9_-]+)/i);
    const token = m && m[1] !== 'posting-api' ? m[1] : '';
    return { platform: 'ashby', boardToken: token };
  }
  if (u.includes('smartrecruiters.com')) {
    const m = u.match(/(?:jobs\.smartrecruiters\.com\/|companies\/)([a-z0-9_-]+)/i);
    return { platform: 'smartrecruiters', boardToken: m ? m[1] : '' };
  }
  if (u.includes('myworkdayjobs.com') || u.includes('workday')) {
    const m = u.match(/https?:\/\/([a-z0-9_-]+)\.wd\d+\.myworkdayjobs\.com/i);
    return { platform: 'workday', boardToken: m ? m[1] : '' };
  }
  if (u.includes('workable.com')) {
    const m = u.match(/apply\.workable\.com\/([a-z0-9_-]+)/i);
    return { platform: 'workable', boardToken: m ? m[1] : '' };
  }

  return { platform: 'generic', boardToken: '' };
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSkillsFromText(text = '') {
  if (!text) return [];
  const lower = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  const found = [];
  const seen = new Set();

  for (const skill of TECH_SKILL_DICTIONARY) {
    const sLower = skill.toLowerCase();
    // Skip 1-letter skills like 'R' unless strict boundary
    const pattern = new RegExp(`(?<![a-z0-9+#.])${escapeRegex(sLower)}(?![a-z0-9+#.])`, 'i');
    if (pattern.test(lower)) {
      const key = sLower === 'golang' ? 'go' : sLower === 'react.js' ? 'react' : sLower === 'express.js' ? 'express' : sLower;
      if (!seen.has(key)) {
        seen.add(key);
        found.push(skill);
      }
    }
  }
  return found;
}

function normalizeSkillList(skills = []) {
  if (!Array.isArray(skills)) return [];
  const clean = [];
  const seen = new Set();
  for (const raw of skills) {
    const s = String(raw || '').trim();
    if (!s || s.toLowerCase() === 'c') continue; // filter out bogus 'c' from python regex
    const key = s.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      // Map common lowercase names to pretty canonical names
      const dictMatch = TECH_SKILL_DICTIONARY.find((d) => d.toLowerCase() === key);
      clean.push(dictMatch || s);
    }
  }
  return clean;
}

// Scoring now lives in jobFilter.js (same rules + formula as the Python agent).
function scoreJobAgainstProfile(job = {}, profile = {}) {
  const { scoreJob } = require('./jobFilter');
  const skills = profile.skills && profile.skills.length ? profile.skills : DEFAULT_PROFILE_SKILLS;
  return scoreJob(job, { skills });
}

const DEFAULT_PROFILE_SKILLS = [
  'Python', 'C++', 'JavaScript', 'PyTorch', 'Scikit-learn', 'NumPy', 'Pandas',
  'LangChain', 'LangGraph', 'Machine Learning', 'Deep Learning', 'Generative AI', 'RAG',
  'Computer Vision', 'SQL', 'MongoDB', 'PostgreSQL', 'Git', 'React', 'Node.js', 'Express',
  'OpenCV', 'FAISS', 'REST API',
];

function extractCompensationAndMeta(text = '', roleType = 'Full-Time', companyRecord = null) {
  const clean = text.replace(/,/g, '');
  let ctcBand = companyRecord?.ctcBand || 'Other';
  let approxCtcLPA = companyRecord?.approxCtcLPA || null;
  let compensationText = '';

  const internshipMeta = {
    season: 'Summer 2027',
    durationWeeks: 10,
    monthlyStipend: 0,
    currency: 'INR',
    ppoPotential: 'High',
    targetGradBatch: '2027',
    perks: '',
  };

  const fullTimeMeta = {
    baseSalaryLPA: 0,
    totalCtcLPA: 0,
    bonusLPA: 0,
    esopsLPA: 0,
    year1InHandLPA: 0,
    bondDetails: 'None',
    noticePeriod: 'Immediate / 2027 Grad',
  };

  // Detect LPA (e.g. "45 LPA", "30-50 LPA", "25 Lakhs per annum")
  const lpaMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(?:LPA|Lakhs?\s*per\s*annum|Lakhs?\s*p\.?a\.?)/i);
  if (lpaMatch) {
    const val = parseFloat(lpaMatch[2] || lpaMatch[1]);
    approxCtcLPA = val;
    compensationText = `${lpaMatch[0]}`;
    fullTimeMeta.totalCtcLPA = val;
    fullTimeMeta.baseSalaryLPA = Math.round(val * 0.65 * 10) / 10;
    fullTimeMeta.bonusLPA = Math.round(val * 0.1 * 10) / 10;
    fullTimeMeta.esopsLPA = Math.round(val * 0.25 * 10) / 10;
    fullTimeMeta.year1InHandLPA = Math.round(val * 0.72 * 10) / 10;
  }

  // Detect monthly stipend (e.g. "₹1,00,000 / month", "80k per month", "1.5 Lakh/month", "stipend of INR 75000")
  const stipendKMatch = clean.match(/(?:stipend|INR|Rs\.?|₹)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(k|K|Lakh|L)?\s*(?:\/|\s*per\s*|\s*a\s*)?(?:month|mo)\b/i)
    || clean.match(/(\d+(?:\.\d+)?)\s*(k|K)\s*(?:\/|\s*per\s*)(?:month|mo)\b/i);
  if (stipendKMatch) {
    let amt = parseFloat(stipendKMatch[1]);
    const unit = (stipendKMatch[2] || '').toLowerCase();
    if (unit === 'k') amt *= 1000;
    else if (unit.startsWith('l')) amt *= 100000;
    else if (amt < 500) amt *= 1000;
    internshipMeta.monthlyStipend = Math.round(amt);
    compensationText = compensationText || `₹${internshipMeta.monthlyStipend.toLocaleString('en-IN')}/month`;
  }

  // Detect USD salary or hourly
  const usdMatch = clean.match(/\$\s*(\d{2,3}(?:000)?)\s*(?:-\s*\$\s*(\d{2,3}(?:000)?))?\s*(?:\/yr|per year|annually|k)?/i);
  if (usdMatch && !compensationText) {
    compensationText = usdMatch[0].trim();
  }

  // If company has approxCtcLPA, populate defaults
  const numericCtc = parseFloat(approxCtcLPA);
  if (!isNaN(numericCtc) && numericCtc > 0) {
    if (numericCtc >= 60) ctcBand = '60+ LPA';
    else if (numericCtc >= 30) ctcBand = '30-60 LPA';
    else if (numericCtc >= 20) ctcBand = '20-30 LPA';

    if (!fullTimeMeta.totalCtcLPA) {
      fullTimeMeta.totalCtcLPA = numericCtc;
      fullTimeMeta.baseSalaryLPA = Math.round(numericCtc * 0.65 * 10) / 10;
      fullTimeMeta.bonusLPA = Math.round(numericCtc * 0.1 * 10) / 10;
      fullTimeMeta.esopsLPA = Math.round(numericCtc * 0.25 * 10) / 10;
      fullTimeMeta.year1InHandLPA = Math.round(numericCtc * 0.72 * 10) / 10;
    }
    if (roleType === 'Internship' && !internshipMeta.monthlyStipend) {
      internshipMeta.monthlyStipend = numericCtc >= 60 ? 150000 : numericCtc >= 30 ? 90000 : 60000;
    }
    if (!compensationText) {
      compensationText = roleType === 'Internship'
        ? `~₹${(internshipMeta.monthlyStipend / 1000).toFixed(0)}K/mo (PPO ~${numericCtc} LPA)`
        : `~${numericCtc} LPA`;
    }
  }

  // Detect graduation batch
  const batchMatch = text.match(/\b(2026|2027|2028)\b/);
  if (batchMatch) {
    internshipMeta.targetGradBatch = batchMatch[1];
  }

  // Detect duration in weeks/months
  const weeksMatch = text.match(/(\d{1,2})\s*weeks?/i);
  const monthsMatch = text.match(/(\d{1,2})\s*months?/i);
  if (weeksMatch) {
    internshipMeta.durationWeeks = parseInt(weeksMatch[1], 10);
  } else if (monthsMatch) {
    internshipMeta.durationWeeks = parseInt(monthsMatch[1], 10) * 4;
  }

  // Season detection
  if (/\bwinter\b/i.test(text)) internshipMeta.season = 'Winter 2027';
  else if (/\bfall|autumn\b/i.test(text)) internshipMeta.season = 'Fall 2026';
  else if (/\bspring\b/i.test(text)) internshipMeta.season = 'Spring 2027';

  return {
    ctcBand,
    approxCtcLPA,
    compensationText,
    internshipMeta,
    fullTimeMeta,
  };
}

function parseJdTextOrHtml({
  text = '',
  url = '',
  titleHint = '',
  companyHint = '',
  locationHint = '',
  profile = {},
  companyRecord = null,
}) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract company name
  let company = companyHint || companyRecord?.name || '';
  if (!company && url) {
    const { boardToken } = detectPlatformAndToken(url, '');
    if (boardToken) {
      company = boardToken.charAt(0).toUpperCase() + boardToken.slice(1);
    } else {
      try {
        const host = new URL(url).hostname.replace(/^www\.|^careers\.|^jobs\./, '');
        const seg = host.split('.')[0];
        if (seg && !['greenhouse', 'lever', 'ashbyhq', 'smartrecruiters', 'workday', 'linkedin'].includes(seg.toLowerCase())) {
          company = seg.charAt(0).toUpperCase() + seg.slice(1);
        }
      } catch (_) {}
    }
  }
  if (!company) {
    const atMatch = text.match(/(?:at|company\s*:|join)\s+([A-Z][A-Za-z0-9.& -]{1,35})/m);
    company = atMatch ? atMatch[1].trim() : 'Tech Company';
  }

  // Extract role title
  let title = titleHint || '';
  if (!title) {
    const roleLine = lines.find((l) =>
      /\b(engineer|developer|intern|scientist|researcher|analyst|architect|sde|swe|manager)\b/i.test(l) &&
      l.length < 100
    );
    let candidate = roleLine || lines[0]?.slice(0, 100) || 'Software Engineer';
    // Clean trailing "at Company..." or sentences after period
    candidate = candidate
      .split(/\.\s+/)[0]
      .replace(/\s+at\s+[A-Z][A-Za-z0-9.& -]+$/i, '')
      .replace(/^(?:Role|Title|Position)\s*[:\-]\s*/i, '')
      .trim();
    title = candidate.slice(0, 80) || 'Software Engineer';
  }

  // Extract location
  let location = locationHint || '';
  if (!location) {
    const locMatch = text.match(/(?:Location\s*[:\-]\s*|based in\s+)([A-Za-z ,/|-]{3,50})/i)
      || text.match(/\b(Bengaluru|Bangalore|Hyderabad|Gurugram|Gurgaon|Noida|New Delhi|Delhi|Mumbai|Pune|Chennai|Remote|London|New York|San Francisco|Singapore|Dubai)(?:,\s*[A-Za-z ]+)?\b/i);
    location = locMatch ? locMatch[1] || locMatch[0] : 'Bengaluru, India';
  }

  const roleType = classifyRoleType(title, '', text);
  const workMode = classifyWorkMode(location, title, text);
  const { platform } = detectPlatformAndToken(url, company);

  const comp = extractCompensationAndMeta(text, roleType, companyRecord);
  const score = scoreJobAgainstProfile(
    { title, description: text, location },
    profile
  );

  // Extract deadline if mentioned
  let deadlineAt = null;
  const dlMatch = text.match(/(?:deadline|apply by|closes on)\s*[:\-]?\s*([A-Za-z0-9 ,/-]{5,25})/i);
  if (dlMatch) {
    const parsed = new Date(dlMatch[1]);
    if (!isNaN(parsed.getTime())) {
      deadlineAt = parsed;
    }
  }

  const stableId = crypto
    .createHash('sha1')
    .update(`${company.toLowerCase()}::${title.toLowerCase()}::${url || text.slice(0, 200)}`)
    .digest('hex')
    .slice(0, 16);

  return {
    stableId,
    title,
    company,
    url: url || `https://careers.${company.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`,
    location,
    workMode,
    roleType,
    ctcBand: comp.ctcBand,
    approxCtcLPA: comp.approxCtcLPA,
    compensationText: comp.compensationText,
    platform: platform === 'unknown' ? 'generic' : platform,
    description: text.slice(0, 12000),
    deadlineAt,
    internshipMeta: comp.internshipMeta,
    fullTimeMeta: comp.fullTimeMeta,
    ...score,
  };
}

// ---------------------------------------------------------------------------
// Seniority + URL hygiene (mirrors job-agent/src/matching/roles.py)
// The user targets interns / fresh grads, so senior-track titles are dropped.
// Rules come from job-agent/config/role_rules.json (shared with the Python agent).
// ---------------------------------------------------------------------------
const _roleRules = require('fs').existsSync(require('path').resolve(__dirname, '../../job-agent/config/role_rules.json'))
  ? JSON.parse(require('fs').readFileSync(require('path').resolve(__dirname, '../../job-agent/config/role_rules.json'), 'utf8'))
  : null;
const SENIOR_TITLE_RE = _roleRules ? new RegExp(_roleRules.senior, 'i') : /(?:senior|staff|principal|lead|director)/i;
const ENTRY_TITLE_RE = _roleRules ? new RegExp(_roleRules.entry_strong, 'i') : /(?:intern|graduate|new\s+grad)/i;

function isSeniorTitle(title) {
  return require('./jobFilter').isSeniorTitle(title);
}

function isValidJobUrl(url) {
  return /^https?:\/\/[^\s]+\.[^\s]+/i.test(String(url || '').trim());
}

module.exports = {
  isSeniorTitle,
  isValidJobUrl,
  SENIOR_TITLE_RE,
  ENTRY_TITLE_RE,
  TECH_SKILL_DICTIONARY,
  KNOWN_BOARDS,
  classifyRoleType,
  classifyWorkMode,
  detectPlatformAndToken,
  extractSkillsFromText,
  normalizeSkillList,
  scoreJobAgainstProfile,
  extractCompensationAndMeta,
  parseJdTextOrHtml,
};
