# Runs Java and C++ of strangers. Build it from this folder, because it needs nothing from the others:
#
#   docker build -t quickdraw-code-runner apps/code-runner
#
# See docs/decisions/040-own-code-runner.md, also for why a plain container alone is not enough for code of strangers.

FROM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS node

FROM eclipse-temurin:21.0.13.1_2-jdk-noble@sha256:94b1944cddd1829ecf6adec6f7b0dd9eb8727320d91309cf053ee9429baf5630 AS java
COPY java/Compile.java /build/
RUN cd /build \
 && javac -d classes Compile.java \
 && jar --create --file compile.jar -C classes . \
 && rm -rf /opt/java/openjdk/jmods /opt/java/openjdk/lib/src.zip /opt/java/openjdk/man /opt/java/openjdk/demo

FROM ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09
# GCC 13.2, which run-code.ts promises. Ubuntu has moved on to 13.3, but keeps the version of its first day.
RUN printf 'Package: src:gcc-13\nPin: version 13.2.0-23ubuntu4\nPin-Priority: 1001\n' > /etc/apt/preferences.d/gcc \
 && apt-get update \
 && apt-get upgrade -y \
 && apt-get install -y --no-install-recommends g++-13 bubblewrap tini \
 && rm -rf /var/lib/apt/lists/* \
 && g++-13 -dumpfullversion | grep -qx 13.2.0
# Newer Ubuntu has a rule for the programs /usr/bin/bwrap and /usr/bin/unshare on the machine outside. It takes away the
# right to become someone else, and reaches into containers. At another place the rule does not fit.
RUN mkdir /usr/lib/code-runner && mv /usr/bin/bwrap /usr/lib/code-runner/ && cp /usr/bin/unshare /usr/lib/code-runner/
# Nearly every program starts with this header, and reading it takes longer than the rest.
# The compiler only uses the prepared one for the same options as in src/run.ts.
RUN header="$(echo '#include <bits/stdc++.h>' | g++-13 -x c++ -M - | grep -o '/[^ ]*/bits/stdc++.h')" \
 && g++-13 -std=c++20 -O2 -fdiagnostics-color=never -x c++-header "$header" -o "$header.gch"

COPY --from=java /opt/java/openjdk /opt/java/openjdk
COPY --from=java /build/compile.jar /usr/lib/code-runner/
# The Java compiler starts in half the time from a picture of its classes
RUN cd /tmp && printf 'import java.util.*;\nclass A { public static void main(String[] a) { List<String> l = new ArrayList<>(); l.forEach(x -> System.out.println(x + 1)); } }\n' > prog.java \
 && /opt/java/openjdk/bin/java -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xmx768m -XX:ArchiveClassesAtExit=/usr/lib/code-runner/compile.jsa \
      -cp /usr/lib/code-runner/compile.jar Compile prog.java \
 && rm -rf /tmp/*

# Not in /usr, so that the programs do not see it
COPY --from=node /usr/local/bin/node /runner/node
COPY src /runner/src
COPY --chmod=644 package.json /runner/

ENV NODE_ENV=production
WORKDIR /runner
EXPOSE 8080
HEALTHCHECK --start-period=30s CMD ["/runner/node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 8080}/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Root on purpose: only root can build the walls and then start the program as somebody else. The program is never root.
# trivy:ignore:DS-0002
USER root
# Bubblewrap leaves a dead process behind each time. Node does not clear away what it did not start, so they would fill
# the list of processes. With -s also when the first process of the machine is another one.
ENTRYPOINT ["/usr/bin/tini", "-s", "--"]
CMD ["/runner/node", "src/server.ts"]
