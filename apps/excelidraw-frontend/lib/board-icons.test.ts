import { expect, it } from "vitest";
import list from "../config/board-icons.json";
import { ICON_GROUPS, findIcons, type BoardIcon } from "./board-icons";

const icons = list as BoardIcon[];
const names = (text: string, group?: string) => findIcons(icons, text, group).map((icon) => icon.name);

it("has a group for every icon, and no name twice", () => {
    const groups = new Set<string>(ICON_GROUPS.map(({ id }) => id));
    for (const icon of icons) expect(groups.has(icon.group), icon.name).toBe(true);
    for (const { id } of ICON_GROUPS) expect(findIcons(icons, "", id).length).toBeGreaterThan(4);
    const all = icons.map((icon) => icon.name.toLowerCase());
    expect(all.filter((name, i) => all.indexOf(name) !== i)).toEqual([]);
});

it("puts the icon with that name first", () => {
    for (const [text, name] of [
        ["client", "Client"], ["server", "Server"], ["aws", "AWS"], ["kubernetes", "Kubernetes"], ["load balancer", "Load Balancer"], ["LOAD", "Load Balancer"],
        ["cache", "Cache"], ["database", "Database"], ["queue", "Message Queue"], ["kafka", "Kafka"], ["s3", "Amazon S3"], ["lambda", "AWS Lambda"], ["user", "User"],
        ["nodejs", "Node.js"], ["node js", "Node.js"], ["next.js", "Next.js"], ["c++", "C++"], ["c#", "C#"], ["azure", "Azure"], ["dns", "DNS"], ["cdn", "CDN"], ["api gateway", "API Gateway"],
    ]) expect(names(text!)[0], text).toBe(name);
});

it("knows other words for the same thing", () => {
    for (const [text, name] of [
        ["k8s", "Kubernetes"], ["golang", "Go"], ["postgres", "PostgreSQL"], ["memcached", "Cache"], ["haproxy", "Load Balancer"], ["zookeeper", "Coordination Service"],
        ["twitter", "X"], ["cloudfront", "Amazon CloudFront"], ["pub sub", "Pub/Sub"], ["pubsub", "Pub/Sub"], ["blob", "Object Storage"], ["bucket", "Amazon S3"], ["mobile", "Mobile App"], ["sns", "Amazon SNS"], ["gke", "Google Kubernetes Engine"],
    ]) expect(names(text!), text).toContain(name);
});

it("has the logos that were asked for", () => {
    for (const name of ["Adobe", "Airflow", "Algolia", "Amazon", "AWS", "Android", "Angular", "Cassandra", "Druid", "Flink", "Hadoop", "Hive", "Kafka", "Maven", "Pulsar", "RocketMQ", "Solr", "Spark", "Tomcat"]) {
        expect(names(name)[0], name).toBe(name);
    }
});

it("searches in one group, and needs every word to fit", () => {
    expect(findIcons(icons, "database", "aws").every((icon) => icon.group === "aws")).toBe(true);
    expect(names("aws queue")).toEqual(["Amazon SQS"]);
    expect(names("zzzz")).toEqual([]);
    expect(names("  ")).toHaveLength(icons.length);
});
