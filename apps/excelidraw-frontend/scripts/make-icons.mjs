/**
 * Writes config/board-icons.json, the icons that can be put on a board.
 *
 *   node scripts/make-icons.mjs <simple-icons folder> [<older simple-icons folder> ...]
 *
 * Logos come from Simple Icons (CC0). Version 13 is the last one with the AWS services, and version 9 still
 * has Azure, so pass both: `npm pack simple-icons@13.21.0` and `npm pack simple-icons@9.21.0`, unpacked.
 * The other symbols come from the installed lucide-react (ISC).
 *
 * One line is one icon: `file | name | more words to find it with`. Without a name it is the logo's own title.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SYMBOLS = {
    parts: `
user | User | person actor customer
users | Users | people group customers clients audience
monitor | Client | desktop computer pc browser frontend
laptop | Laptop | client computer
smartphone | Mobile App | client phone ios android device
tablet-smartphone | Devices | client tablet phone mobile
app-window | Web App | client browser frontend website ui page
globe | Browser | client web internet world www
server | Server | backend host machine vm instance application
server-cog | Application Server | app backend service host
server-crash | Failed Server | down crash outage failure
split | Load Balancer | lb traffic nginx haproxy elb alb distribute
door-open | API Gateway | entry gateway kong apigee
waypoints | Reverse Proxy | proxy nginx envoy haproxy sidecar
component | Microservice | service module
blocks | Services | microservices modules
square-function | Function | serverless lambda faas
cog | Worker | background job consumer processor
bot | Bot | crawler robot agent chatbot automation
database | Database | db sql storage rdbms nosql
database-zap | Cache | redis memcached in-memory fast
database-backup | Database Replica | backup standby follower read copy
table-2 | Table | rows columns schema sheet
hard-drive | Block Storage | disk volume ssd ebs
archive | Object Storage | blob bucket s3 files archive
warehouse | Data Warehouse | olap analytics redshift snowflake
layers | Data Lake | layers hdfs storage
folder-tree | File System | files folders directory nfs hdfs
file-text | File | document
files | Files | documents copies
image | Image | photo picture media thumbnail
video | Video | media movie stream
music | Audio | music song sound media
list-ordered | Message Queue | mq queue rabbitmq sqs kafka fifo tasks
radio-tower | Pub/Sub | publish subscribe topic broker sns events
radio | Event Stream | streaming kafka kinesis events log
inbox | Dead Letter Queue | dlq failed messages inbox
webhook | Webhook | callback event http
arrow-left-right | WebSocket | realtime two-way connection duplex
cable | Connection | link socket wire
cloud | Cloud | internet provider hosting
earth | CDN | content delivery network edge cloudfront akamai global
map-pin | Edge Location | pop region place location
network | Network | vpc subnet lan topology
router | Router | network device gateway wifi
languages | DNS | domain name resolver translate route53
brick-wall | Firewall | waf security block
shield-check | Security | protection waf safe
lock | Lock | mutex distributed lock security encryption
key-round | Secret Key | api key token credentials kms
fingerprint | Authentication | auth login identity sso biometric
id-card | Identity | account profile user auth
vault | Vault | secrets safe hsm
gauge | Rate Limiter | throttle limit speed quota
activity | Monitoring | health metrics heartbeat alerts observability
chart-line | Metrics | graph analytics chart monitoring
chart-column | Analytics | reports statistics chart dashboard
scroll-text | Logs | logging audit history
bell | Notification | push alert notify
mail | Email | mail smtp message
message-square | Chat | message sms text messaging
search | Search | find query index elasticsearch
scan-search | Search Index | inverted index lookup elasticsearch
calendar-clock | Scheduler | cron job timer schedule airflow
clock | Clock | time ttl expiry
timer | Timer | timeout countdown delay
workflow | Workflow | pipeline orchestration steps dag
filter | Filter | bloom filter stream processing funnel
combine | Aggregator | merge combine reduce fan-in
git-merge | Merge | join fan-in
hash | Hash | consistent hashing shard id
binary | Encoder | binary bits serialize transcode compression
rows-3 | Shards | partitions sharding split
boxes | Cluster | nodes group replicas
box | Node | box unit object
container | Container | docker image pod shipping
package | Package | artifact parcel release order
circuit-board | Coordination Service | zookeeper etcd consensus leader election raft hardware
circle-x | Circuit Breaker | stop failure resilience
refresh-cw | Retry | sync refresh repeat replication
shuffle | Shuffle | random mapreduce
cpu | Compute | processor cpu cores machine
memory-stick | Memory | ram in-memory
settings | Configuration | config settings
toggle-left | Feature Flag | toggle switch rollout
brain-circuit | Machine Learning | ai ml model inference recommendation
sparkles | AI Model | llm gpt generation inference
terminal | Terminal | cli console shell command line
code-xml | Code | source api program
braces | Payload | json api data request response
bug | Bug | error defect
rocket | Deployment | release launch ship ci cd
git-branch | Version Control | git branch repository
link | Link | url shortener
triangle-alert | Warning | alert error danger
circle-check | Success | done ok healthy`,
    things: `
credit-card | Payment | card checkout stripe billing pay
wallet | Wallet | money balance pay
banknote | Money | cash atm bank payment
landmark | Bank | finance institution
receipt | Invoice | bill receipt order
shopping-cart | Cart | shop checkout ecommerce basket
store | Shop | store seller merchant restaurant
ticket | Ticket | booking event movie seat
tag | Price Tag | label offer discount
truck | Delivery | logistics shipping order
bike | Rider | delivery bicycle courier
car | Car | driver ride taxi cab parking
map | Map | navigation location route
navigation | Location | gps tracking geo
house | Home | house property
building-2 | Company | office building organisation
hotel | Hotel | booking room
plane | Flight | airline travel booking
train-front | Train | railway metro
bus | Bus | transport
hospital | Hospital | health clinic
stethoscope | Doctor | health medical
utensils | Restaurant | food menu order
graduation-cap | Education | school student course
book | Book | library reading
newspaper | News Feed | timeline articles posts
heart | Like | favourite love
star | Rating | review favourite star
thumbs-up | Upvote | like vote
trophy | Leaderboard | score rank winner game
gamepad-2 | Game | gaming player controller
tv | TV | streaming screen
watch | Smart Watch | wearable device iot
camera | Camera | photo cctv device
mic | Microphone | voice audio recording
headphones | Headphones | audio support music
phone | Phone Call | call voip telephone
printer | Printer | print device
satellite | Satellite | space gps
wifi | Wi-Fi | wireless network
plug | Plug-in | integration adapter power
factory | Factory | industry producer manufacturing
upload | Upload | send file
download | Download | get file
eye | Views | watch visibility impressions
flag | Flag | report milestone
wrench | Tools | maintenance repair
trash-2 | Delete | bin garbage collection remove`,
    aws: `
bell-ring | Amazon SNS | aws notification pub sub topic
radio | Amazon Kinesis | aws stream events
earth | Amazon CloudFront | aws cdn edge
network | Amazon VPC | aws private network subnet
workflow | AWS Step Functions | aws workflow orchestration
calendar-clock | Amazon EventBridge | aws events bus schedule
key-round | AWS KMS | aws encryption keys
vault | AWS Secrets Manager | aws secrets
hard-drive | Amazon EBS | aws block storage volume
folder-tree | Amazon EFS | aws file system
brick-wall | AWS WAF | aws firewall security
database | Amazon Aurora | aws database sql
brain-circuit | Amazon SageMaker | aws machine learning
sparkles | Amazon Bedrock | aws ai model llm`,
    gcp: `
rocket | Cloud Run | google gcp serverless containers
square-function | Cloud Functions | google gcp serverless
database | Cloud SQL | google gcp database
server | Compute Engine | google gcp vm server
boxes | Google Kubernetes Engine | gke gcp cluster`,
    azure: `
boxes | Azure Kubernetes Service | aks microsoft cluster
archive | Azure Blob Storage | microsoft object storage files
database | Azure Cosmos DB | microsoft nosql database
list-ordered | Azure Service Bus | microsoft message queue
radio | Azure Event Hubs | microsoft stream events
server | Azure Virtual Machines | microsoft vm server
fingerprint | Microsoft Entra ID | azure active directory auth login`,
};

const LOGOS = {
    aws: `
amazonaws | AWS | amazon web services cloud
amazonec2 | Amazon EC2 | aws server vm compute instance
awslambda | AWS Lambda | amazon serverless function
amazons3 | Amazon S3 | aws bucket object storage files
amazonrds | Amazon RDS | aws database sql
amazondynamodb | Amazon DynamoDB | aws nosql database key value
amazonelasticache | Amazon ElastiCache | aws cache redis memcached
amazonsqs | Amazon SQS | aws queue message
amazonapigateway | Amazon API Gateway | aws gateway rest
awselasticloadbalancing | Elastic Load Balancing | aws elb alb nlb load balancer
amazonroute53 | Amazon Route 53 | aws dns domain
amazoncloudwatch | Amazon CloudWatch | aws monitoring logs metrics
amazoncognito | Amazon Cognito | aws auth login users
amazoniam | AWS IAM | amazon permissions roles access
amazonecs | Amazon ECS | aws containers docker
amazoneks | Amazon EKS | aws kubernetes cluster
awsfargate | AWS Fargate | amazon serverless containers
amazonredshift | Amazon Redshift | aws data warehouse
amazondocumentdb | Amazon DocumentDB | aws mongodb database
amazonsimpleemailservice | Amazon SES | aws email
awsamplify | AWS Amplify | amazon hosting frontend`,
    gcp: `
googlecloud | Google Cloud | gcp cloud
googlebigquery | BigQuery | google gcp data warehouse
googlebigtable | Bigtable | google gcp nosql database
googlecloudspanner | Cloud Spanner | google gcp sql database
googlecloudstorage | Cloud Storage | google gcp bucket object files
googlepubsub | Google Pub/Sub | gcp queue events topic
googledataflow | Dataflow | google gcp stream batch
firebase | | google gcp mobile backend realtime`,
    azure: `
microsoftazure | Azure | microsoft cloud
azurefunctions | Azure Functions | microsoft serverless
azuredevops | Azure DevOps | microsoft ci cd
azurepipelines | Azure Pipelines | microsoft ci cd
azuredataexplorer | Azure Data Explorer | microsoft analytics
microsoftsqlserver | SQL Server | azure mssql database`,
    data: `
postgresql | | sql database relational
mysql | | sql database relational
mariadb | | sql database relational
sqlite | | sql database embedded
oracle | Oracle | sql database java
mongodb | | nosql document database
redis | | cache key value in-memory database
apachecassandra | Cassandra | apache nosql wide column database
scylladb | | nosql wide column database
apachecouchdb | CouchDB | apache nosql document database
couchbase | | nosql document database
apachehbase | HBase | apache nosql wide column database
neo4j | | graph database
arangodb | | graph document database
dgraph | | graph database
cockroachlabs | CockroachDB | distributed sql database
planetscale | | mysql database
vitess | | mysql sharding database
singlestore | | sql database
supabase | | postgres backend auth
influxdb | | time series database
timescale | | time series database
victoriametrics | | time series metrics
clickhouse | | olap analytics columnar database
snowflake | | data warehouse cloud
databricks | | data lake spark analytics
duckdb | | olap embedded database
trino | | sql query engine
presto | | sql query engine
elasticsearch | | search engine index elk
opensearch | | search engine index
apachesolr | Solr | apache search engine index
apachelucene | Lucene | apache search index
algolia | | search hosted
milvus | | vector database embeddings
minio | | object storage s3
ceph | | storage distributed
etcd | | key value consensus coordination configuration
apachekafka | Kafka | apache queue stream events broker pub sub
rabbitmq | | message queue broker amqp
apachepulsar | Pulsar | apache queue stream pub sub
apacherocketmq | RocketMQ | apache message queue broker
natsdotio | NATS | message queue pub sub
mqtt | | iot message broker protocol
eclipsemosquitto | Mosquitto | mqtt broker iot
celery | | task queue worker python
apachespark | Spark | apache big data batch processing
apacheflink | Flink | apache stream processing
apachestorm | Storm | apache stream processing
apachehadoop | Hadoop | apache hdfs mapreduce big data
apachehive | Hive | apache data warehouse sql
apachedruid | Druid | apache olap real-time analytics
apachekylin | Kylin | apache olap
apacheparquet | Parquet | apache file format columnar
apachenifi | NiFi | apache data flow
apacheairflow | Airflow | apache workflow scheduler dag
apachesuperset | Superset | apache dashboard bi
dbt | dbt | data transform
temporal | | workflow orchestration
tableau | | dashboard bi charts
powerbi | Power BI | microsoft dashboard charts
looker | | dashboard bi google
metabase | | dashboard bi`,
    devops: `
docker | | container image
kubernetes | | k8s cluster container orchestration
helm | | kubernetes charts
podman | | container
rancher | | kubernetes
k3s | K3s | kubernetes light
redhatopenshift | OpenShift | red hat kubernetes
istio | | service mesh
linkerd | | service mesh
envoyproxy | Envoy | proxy service mesh load balancer
cilium | | network ebpf kubernetes
nginx | | web server load balancer reverse proxy
apache | Apache HTTP Server | web server
apachetomcat | Tomcat | apache java web server
traefikproxy | Traefik | load balancer reverse proxy
kong | | api gateway
consul | | service discovery hashicorp configuration
vault | HashiCorp Vault | secrets
terraform | | infrastructure as code hashicorp
nomad | | orchestration hashicorp
ansible | | configuration automation
pulumi | | infrastructure as code
jenkins | | ci cd build
githubactions | GitHub Actions | ci cd
circleci | | ci cd
argo | Argo CD | kubernetes deploy ci cd
gitlab | | git repository ci cd
github | | git repository code
bitbucket | | git repository
git | | version control
prometheus | | metrics monitoring alerts
grafana | | dashboard metrics monitoring
datadog | | monitoring metrics logs
newrelic | New Relic | monitoring
splunk | | logs monitoring
elasticstack | Elastic Stack | elk logs
logstash | | logs elk
kibana | | logs dashboard elk
fluentd | | logs collector
graylog | | logs
jaeger | | tracing
opentelemetry | | tracing metrics observability
sentry | | errors monitoring
pagerduty | PagerDuty | on-call alerts
cloudflare | | cdn dns waf edge
akamai | | cdn edge
fastly | | cdn edge
vercel | | hosting deploy
netlify | | hosting deploy
heroku | | hosting platform
digitalocean | | cloud hosting
openstack | | cloud private
vmware | VMware | virtual machine
linux | | operating system server
ubuntu | | linux operating system
redhat | Red Hat | linux
windows | | microsoft operating system
apple | | mac ios
android | | mobile phone app
ios | iOS | apple mobile phone app
auth0 | | login authentication identity
okta | | login authentication sso
keycloak | | login authentication sso
clerk | | login authentication
jsonwebtokens | JWT | json web token auth
openid | OpenID | auth login oauth
letsencrypt | Let's Encrypt | tls ssl certificate https
sonarqube | SonarQube | code quality
apachemaven | Maven | apache java build
gradle | | java build
apachejmeter | JMeter | apache load test
postman | | api test
swagger | | api documentation openapi`,
    code: `
openjdk | Java | jdk jvm language
python | | language
javascript | | js language
typescript | | ts language
go | Go | golang language
rust | | language
cplusplus | C++ | cpp language
c | C | language
csharp | C# | dotnet language
dotnet | .NET | microsoft csharp
kotlin | | language android
swift | | language ios
scala | | language jvm
ruby | | language
php | | language
elixir | | language
erlang | | language
dart | | language flutter
html5 | HTML | web
css3 | CSS | web
react | | frontend javascript native
nextdotjs | Next.js | frontend react
angular | | frontend
vuedotjs | Vue.js | frontend
svelte | | frontend
flutter | | mobile app
redux | | state react
tailwindcss | Tailwind CSS | css
nodedotjs | Node.js | javascript server backend
express | | node server backend
nestjs | NestJS | node server backend
bun | | javascript runtime
deno | | javascript runtime
springboot | Spring Boot | java backend server
spring | | java backend
hibernate | | java orm
quarkus | | java backend
django | | python backend
flask | | python backend
fastapi | FastAPI | python backend api
rubyonrails | Ruby on Rails | backend
laravel | | php backend
graphql | | api query
prisma | | orm database
socketdotio | Socket.IO | websocket realtime
webrtc | WebRTC | video call realtime peer
webassembly | WebAssembly | wasm
tensorflow | | machine learning ai
pytorch | | machine learning ai
scikitlearn | scikit-learn | machine learning
huggingface | Hugging Face | machine learning ai models
langchain | LangChain | ai llm
ollama | | ai llm local
jupyter | | notebook python
json | | data format`,
    apps: `
google | | search company
googlechrome | Chrome | browser client google
firefoxbrowser | Firefox | browser client
safari | | browser client apple
googlemaps | Google Maps | location navigation
googledrive | Google Drive | files storage
googleanalytics | Google Analytics | tracking
gmail | | email google
googlegemini | Gemini | google ai llm
openai | OpenAI | ai llm chatgpt gpt
anthropic | | ai llm claude
claude | | ai llm anthropic
amazon | | shop ecommerce company
microsoft | | company
meta | | facebook company
facebook | | social meta
instagram | | social photos meta
whatsapp | WhatsApp | chat messaging meta
telegram | | chat messaging
discord | | chat voice
slack | | chat work
x | X | twitter social
linkedin | LinkedIn | social jobs
reddit | | social forum
pinterest | | social photos
snapchat | | social photos
tiktok | TikTok | social video
youtube | YouTube | video streaming
netflix | | video streaming movies
twitch | | video streaming games
spotify | | music streaming
zoom | | video call meeting
microsoftteams | Microsoft Teams | video call meeting chat
uber | | ride taxi
airbnb | | booking travel
doordash | DoorDash | food delivery
swiggy | | food delivery
zomato | | food delivery
flipkart | | shop ecommerce
ebay | eBay | shop ecommerce auction
shopify | | shop ecommerce
paypal | PayPal | payment
stripe | | payment billing
razorpay | | payment billing
paytm | | payment upi wallet
phonepe | PhonePe | payment upi wallet
visa | | payment card
mastercard | | payment card
googlepay | Google Pay | payment upi wallet
applepay | Apple Pay | payment wallet
twilio | | sms voice messaging
sendgrid | SendGrid | email
mailchimp | | email marketing
dropbox | | files storage
notion | | notes documents
jira | | tickets project
confluence | | documents wiki
trello | | board tasks project
figma | | design
adobe | | design company
zendesk | | support tickets
salesforce | | crm
hubspot | HubSpot | crm marketing
wordpress | WordPress | cms website blog
unity | | game engine
nvidia | NVIDIA | gpu
raspberrypi | Raspberry Pi | iot device
arduino | | iot device`,
};

const lucide = new URL("../node_modules/lucide-react/dist/esm/icons/", import.meta.url);
const folders = process.argv.slice(2);
if (folders.length === 0) throw new Error("Give the folder of an unpacked simple-icons package");

const rows = (text) => text.trim().split("\n").map((line) => {
    const [file, name = "", words = ""] = line.split("|").map((part) => part.trim());
    return { file, name, words };
});

const NUMBER = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)";
const FIRST_MOVE = new RegExp(`^m\\s*(${NUMBER})[\\s,]*(${NUMBER})\\s*,?\\s*`);

/**
 * A path may start with a relative move. Joined to the path before, it would start where that one ended.
 * Pairs of numbers right after the move are relative lines, and have to stay so.
 */
const absoluteStart = (d) => d.replace(FIRST_MOVE, (move, x, y) => `M${x} ${y}${/[a-z]/i.test(d[move.length] ?? "z") ? "" : "l"}`);

/** The outline of a basic SVG element as a path. */
function outline([tag, a]) {
    const n = (key) => Number(a[key] ?? 0);
    const ellipse = (cx, cy, rx, ry) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
    switch (tag) {
        case "path": return absoluteStart(a.d);
        case "line": return `M${n("x1")} ${n("y1")}L${n("x2")} ${n("y2")}`;
        case "circle": return ellipse(n("cx"), n("cy"), n("r"), n("r"));
        case "ellipse": return ellipse(n("cx"), n("cy"), n("rx"), n("ry"));
        case "polyline": return `M${a.points}`;
        case "polygon": return `M${a.points}z`;
        case "rect": {
            const [x, y, w, h] = ["x", "y", "width", "height"].map(n), r = Number(a.rx ?? a.ry ?? 0);
            if (!r) return `M${x} ${y}h${w}v${h}h${-w}z`;
            const corner = (dx, dy) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
            return `M${x + r} ${y}h${w - 2 * r}${corner(r, r)}v${h - 2 * r}${corner(-r, r)}h${2 * r - w}${corner(-r, -r)}v${2 * r - h}${corner(r, -r)}z`;
        }
        default: throw new Error(`Unknown element ${tag}`);
    }
}

async function symbol({ file, name, words }) {
    const { __iconNode } = await import(new URL(`${file}.js`, lucide));
    return { name, words, line: true, path: __iconNode.map(outline).join("") };
}

function logo({ file, name, words }) {
    const from = folders.map((folder) => join(folder, "icons", `${file}.svg`)).find(existsSync);
    if (!from) throw new Error(`No logo called ${file}`);
    const svg = readFileSync(from, "utf8");
    if (!svg.includes('viewBox="0 0 24 24"')) throw new Error(`${file} is not 24 by 24`);
    const paths = [...svg.matchAll(/ d="([^"]+)"/g)];
    if (paths.length !== 1) throw new Error(`${file} has ${paths.length} paths`);
    return { name: name || /<title>([^<]+)/.exec(svg)[1], words, path: paths[0][1] };
}

const icons = [];
for (const group of ["parts", "aws", "gcp", "azure", "data", "devops", "code", "apps", "things"]) {
    const found = [...rows(LOGOS[group] ?? "\n").filter((r) => r.file).map(logo), ...await Promise.all(rows(SYMBOLS[group] ?? "\n").filter((r) => r.file).map(symbol))];
    icons.push(...found.map(({ name, words, ...drawing }) => ({ name, group, words, ...drawing })));
}

const target = fileURLToPath(new URL("../config/board-icons.json", import.meta.url));
writeFileSync(target, `[\n${icons.map((icon) => JSON.stringify(icon)).join(",\n")}\n]\n`);
console.log(`${icons.length} icons, longest path ${Math.max(...icons.map((i) => i.path.length))}`);
