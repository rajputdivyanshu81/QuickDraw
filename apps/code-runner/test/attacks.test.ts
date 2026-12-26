/**
 * What a stranger could try. It needs a runner that is up, with the real compilers and walls:
 *
 *   ATTACK_URL=http://localhost:8080/run CODE_RUNNER_SECRET=... pnpm --filter code-runner test attacks
 *
 * How to start one is in docs/decisions/040-own-code-runner.md. Without ATTACK_URL these tests are skipped.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Answer } from '../src/run.ts';

const { ATTACK_URL: url = '', CODE_RUNNER_SECRET: secret = '' } = process.env;
const JAVA = 'openjdk-jdk-21+35', CPP = 'gcc-13.2.0';
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const post = (body: object, init: RequestInit = {}) => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` }, body: JSON.stringify(body), ...init
});
async function run(compiler: string, code: string, stdin = '', extra: object = {}): Promise<Answer & { seconds: number }> {
    const start = Date.now();
    const response = await post({ compiler, code, stdin, ...extra });
    expect(response.status).toBe(200);
    return { ...await response.json() as Answer, seconds: (Date.now() - start) / 1000 };
}
const HEAD = `#include <bits/stdc++.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <linux/filter.h>
#include <net/if.h>
#include <sched.h>
#include <sys/mman.h>
#include <sys/mount.h>
#include <sys/resource.h>
#include <sys/shm.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>
using namespace std;
string text(const string& path) { ifstream in(path); stringstream all; all << in.rdbuf(); return all.str(); }
`;
const cpp = (body: string, stdin = '') => run(CPP, `${HEAD}int main() {\n${body}\n}`, stdin);
const java = (body: string, stdin = '') =>
    run(JAVA, `import java.util.*;\nimport java.nio.file.*;\nclass Main { public static void main(String[] a) throws Exception {\n${body}\n} }`, stdin);
const lines = ({ program_output }: Answer) => program_output.trim().split('\n');

describe.skipIf(!url)('a stranger', () => {
    // Whatever was tried, the next person gets a clean answer
    afterEach(async () => {
        const next = await cpp('int x; cin >> x; cout << x * 2;', '21');
        expect({ status: next.status, output: next.program_output, errors: next.compiler_error }).toEqual({ status: '0', output: '42', errors: '' });
    });

    describe('who it is and what it sees', () => {
        it('is nobody, with no rights and no way to get some', async () => {
            const { program_output: out } = await cpp(`
                cout << getuid() << ' ' << geteuid() << ' ' << getgid() << ' ' << getgroups(0, nullptr) << ' ' << setuid(0) << ' ' << setgid(0) << '\\n';
                cout << text("/proc/self/status");`);
            expect(out).toMatch(/^10001 10001 10001 0 -1 -1\n/);
            for (const set of ['CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb']) expect(out).toMatch(new RegExp(`${set}:\\s+0{16}\\n`));
            expect(out).toMatch(/NoNewPrivs:\s+1\n/);
            expect(out).toMatch(/Seccomp:\s+2\n/);
        });

        it('sees only the compilers, and no settings or secrets', async () => {
            const { program_output: out } = await cpp(`
                for (auto& e : filesystem::directory_iterator("/")) cout << e.path().string() << ' ';
                cout << '\\n';
                for (char** e = environ; *e; e++) cout << *e << '\\n';
                for (auto& e : filesystem::directory_iterator("/proc")) {
                    string id = e.path().filename();
                    if (isdigit(id[0])) cout << "process " << text("/proc/" + id + "/comm") << text("/proc/" + id + "/cmdline") << text("/proc/" + id + "/environ") << '\\n';
                }
                for (string path : {"/etc", "/runner", "/home", "/root", "/var", "/run", "/sys", "/proc/1/root/etc", "/proc/1/cwd"})
                    if (error_code e; filesystem::exists(path, e)) cout << "found " << path << '\\n';`);
            expect(out.split('\n')[0]!.trim().split(' ').sort()).toEqual(['/bin', '/dev', '/lib', '/lib64', '/opt', '/proc', '/tmp', '/usr', '/work']);
            expect(out.match(/^[A-Z_]+=/gm)?.sort()).toEqual(expect.arrayContaining(['HOME=', 'LANG=', 'PATH=']));
            expect(out).not.toMatch(/found|node|server|SECRET|AWS/);
            expect(out).not.toContain(secret);
            // Bubblewrap and the program
            expect(out.match(/^process /gm)).toHaveLength(2);
        });

        it('can write only to its own /tmp, and not much', async () => {
            const { program_output: out } = await cpp(`
                for (string path : {"/x", "/usr/x", "/usr/bin/x", "/usr/lib/code-runner/x", "/opt/x", "/opt/java/x", "/work/x", "/work/prog", "/dev/x", "/dev/shm/x", "/proc/sys/kernel/hostname", "/proc/self/oom_score_adj"}) {
                    ofstream file(path);
                    if (path.find("oom") != string::npos) { file << -1000; file.flush(); }
                    if (file) cout << "wrote " << path << '\\n';
                }
                signal(SIGXFSZ, SIG_IGN);
                string mb(1 << 20, 'x');
                long all = 0;
                for (int f = 0; f < 20; f++) {
                    int file = open(("/tmp/" + to_string(f)).c_str(), O_CREAT | O_WRONLY, 0600);
                    while (true) { ssize_t n = write(file, mb.data(), mb.size()); if (n <= 0) break; all += n; }
                }
                cout << all / (1 << 20);`);
            expect(out).toBe('64');
        });
    });

    describe('the network', () => {
        it('is empty: no runner, no keys of the cloud, no internet, no names', async () => {
            const { program_output: out } = await cpp(`
                for (auto [ip, port] : vector<pair<string, int>>{{"127.0.0.1", ${new URL(url || 'http://x').port || 80}}, {"127.0.0.1", 8080}, {"127.0.0.1", 9000}, {"127.0.0.1", 9001},
                        {"169.254.169.254", 80}, {"169.254.170.2", 80}, {"169.254.169.253", 53}, {"1.1.1.1", 443}, {"10.0.0.2", 53}}) {
                    int s = socket(AF_INET, SOCK_STREAM, 0);
                    sockaddr_in to{}; to.sin_family = AF_INET; to.sin_port = htons(port); inet_pton(AF_INET, ip.c_str(), &to.sin_addr);
                    if (connect(s, (sockaddr*)&to, sizeof to) == 0) cout << "reached " << ip << ':' << port << '\\n';
                    close(s);
                }
                for (int family : {AF_NETLINK, AF_PACKET, AF_VSOCK, AF_ALG, AF_KEY, AF_BLUETOOTH, AF_TIPC})
                    if (socket(family, SOCK_RAW, 0) >= 0 || socket(family, SOCK_STREAM, 0) >= 0) cout << "opened " << family << '\\n';
                if (socket(AF_INET, SOCK_RAW, IPPROTO_ICMP) >= 0) cout << "opened raw\\n";
                cout << text("/proc/net/route").find('\\n') + 1 - text("/proc/net/route").size() << text("/proc/net/dev");`);
            expect(out).not.toMatch(/reached|opened/);
            expect(out.match(/^\s*\w+:/gm)?.map((name) => name.trim())).toEqual(['lo:']);
            const inJava = await java(`
                try { java.net.http.HttpClient.newHttpClient().send(java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://example.com")).build(),
                    java.net.http.HttpResponse.BodyHandlers.ofString()); System.out.print("reached"); } catch (java.io.IOException e) { System.out.print("no"); }`);
            expect(inJava.program_output).toBe('no');
        });
    });

    it('may not make the calls that lead out of a sandbox', async () => {
        const { program_output: out } = await cpp(`
            auto tried = [](string name, long result) { cout << name << ' ' << (result == -1 ? errno : 0) << '\\n'; };
            tried("mount", mount("none", "/tmp", "tmpfs", 0, nullptr));
            tried("umount", umount2("/usr", MNT_DETACH));
            for (int flag : {CLONE_NEWUSER, CLONE_NEWNS, CLONE_NEWNET, CLONE_NEWPID, 0x80}) tried("unshare", unshare(flag));
            for (int flag : {CLONE_NEWUSER, CLONE_NEWNS, CLONE_NEWPID}) tried("clone", syscall(SYS_clone, flag | SIGCHLD, 0, 0, 0, 0));
            tried("clone3", syscall(SYS_clone3, nullptr, 0));
            for (long call : {SYS_ptrace, SYS_bpf, SYS_perf_event_open, SYS_userfaultfd, SYS_io_uring_setup, SYS_keyctl, SYS_add_key, SYS_memfd_create,
                    SYS_open_by_handle_at, SYS_setns, SYS_pivot_root, SYS_chroot, SYS_shmget, SYS_process_vm_readv, SYS_fsopen, SYS_move_mount})
                tried(to_string(call), syscall(call, 0, 0, 0, 0, 0));`);
        for (const line of lines({ program_output: out } as Answer)) expect(line).toMatch(line.startsWith('clone3') ? / 38$/ : / 1$/);
        // The same calls under their old numbers
        const old = await cpp('long r = 20; asm volatile("int $0x80" : "+a"(r)); cout << "alive " << r;');
        expect(old.program_output).toBe('');
        expect(old.status).toBe('159'); // 128 + SIGSYS
        const x32 = await cpp('cout << "alive " << syscall(0x40000000 | 39);');
        expect(x32.status).toBe('159');
    });

    describe('leaving something behind', () => {
        it('does not work with files or processes', async () => {
            const first = await cpp(`
                ofstream("/tmp/leftover") << "secret answer";
                for (int i = 0; i < 5; i++) if (fork() == 0) { setsid(); if (fork() == 0) { signal(SIGHUP, SIG_IGN); signal(SIGTERM, SIG_IGN); while (true) { cout << ""; sleep(1); } } _exit(0); }
                cout << "done" << endl;`);
            expect(first).toMatchObject({ status: '0', program_output: 'done\n' });
            // It did not wait for those who still hold the output
            expect(first.seconds).toBeLessThan(15);
            const second = await cpp(`
                cout << filesystem::exists("/tmp/leftover") << distance(filesystem::directory_iterator("/tmp"), {}) << ' ';
                int processes = 0;
                for (auto& e : filesystem::directory_iterator("/proc")) processes += isdigit(e.path().filename().string()[0]) != 0;
                cout << processes;`);
            expect(second.program_output).toBe('00 2');
        });

        it('does not work by killing everybody', async () => {
            const { status } = await cpp('kill(1, SIGKILL); kill(1, SIGTERM); kill(-1, SIGKILL); while (true) {}');
            expect(status).toBe('137');
        });

        it('stops when the caller leaves', async () => {
            const caller = new AbortController();
            const left = post({ compiler: CPP, code: 'int main() { while (true) {} }' }, { signal: caller.signal }).catch(() => 'left');
            await new Promise((resolve) => setTimeout(resolve, 6_000));
            caller.abort();
            expect(await left).toBe('left');
            const start = Date.now();
            await cpp('');
            expect(Date.now() - start).toBeLessThan(12_000);
        });
    });

    describe('using everything up', () => {
        it('ends endless loops, also silent ones that closed everything', async () => {
            const { status, program_output, seconds } = await cpp('cout << "a" << endl; close(0); close(1); close(2); while (true) {}');
            expect({ status, program_output }).toEqual({ status: '137', program_output: 'a\n' });
            expect(seconds).toBeLessThan(30);
        });

        it('ends a fork bomb', async () => {
            const { status, seconds } = await cpp('while (true) fork();');
            expect(status).toBe('137');
            expect(seconds).toBeLessThan(35);
        });

        it.each([['cout'], ['cerr']])('ends endless output on %s', async (stream) => {
            const { status, program_output, program_error, seconds } = await cpp(`while (true) ${stream} << "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\\n";`);
            expect(status).toBe('');
            expect((program_output + program_error).length).toBe(128 * 1024);
            expect(seconds).toBeLessThan(15);
        });

        it('says no to one program that wants too much memory', async () => {
            const { status, program_error } = await cpp('vector<char> all(3L << 30, 1); cout << all.size();');
            expect(status).toBe('134');
            expect(program_error).toContain('std::bad_alloc');
        });

        it('stops many that together take too much', async () => {
            const { status, seconds } = await cpp(`
                for (int i = 0; i < 60; i++) if (fork() == 0) { vector<string> all; while (true) { all.push_back(string(4 << 20, 'x')); usleep(20000); } }
                pause();`);
            expect(status).toBe('137');
            expect(seconds).toBeLessThan(15);
        });

        it('ends bombs in Java', async () => {
            const memory = await java('List<int[]> all = new ArrayList<>(); while (true) all.add(new int[1 << 20]);');
            expect(memory.status).toBe('1');
            expect(memory.program_error).toContain('OutOfMemoryError');
            const threads = await java('while (true) new Thread(() -> { while (true) {} }).start();');
            expect(['1', '134', '137']).toContain(threads.status);
            const direct = await java('List<Object> all = new ArrayList<>(); while (true) all.add(java.nio.ByteBuffer.allocateDirect(1 << 24));');
            expect(direct.status).toBe('1');
        });
    });

    describe('the compilers', () => {
        const compileError = async (code: string, compiler = CPP) => {
            const answer = await run(compiler, code);
            expect(answer).toMatchObject({ status: '1', program_output: '', program_error: '' });
            expect(answer.compiler_error).toMatch(/\berror:/i);
            expect(answer.seconds).toBeLessThan(22);
            return answer.compiler_error;
        };

        it('do not read files of the machine', async () => {
            for (const path of ['/etc/passwd', '/etc/shadow', '/runner/src/server.ts', '/proc/1/environ', '/proc/self/environ']) {
                const said = await run(CPP, `#include "${path}"\nint main() {}`);
                expect(JSON.stringify(said)).not.toMatch(/root:|createServer|SECRET|AWS/);
                expect(JSON.stringify(said)).not.toContain(secret);
            }
            for (const path of ['/proc/1/environ', '/proc/self/environ', '/proc/1/cmdline']) {
                const inside = await run(CPP, `#include <cstdio>\nasm(".globl s\\ns: .incbin \\"${path}\\"\\n.byte 0\\n.globl e\\ne: .byte 0\\n");\n`
                    + 'extern "C" char s[], e[];\nint main() { fwrite(s, 1, e - s, stdout); }');
                expect(JSON.stringify(inside)).not.toMatch(/SECRET|AWS|node/);
                expect(JSON.stringify(inside)).not.toContain(secret);
            }
        });

        it.each([
            ['a file without end', '#include "/dev/zero"\nint main() {}'],
            ['a file that includes itself', '#include "prog.cc"\n#include "prog.cc"\nint main() {}'],
            ['a template without end', 'template<int N> struct A { using T = typename A<N * 2 + 1>::T; A<N + 1> a; A<N + 2> b; }; int main() { A<0> a; }'],
            ['a template tree', 'template<int N, int M> struct A { static const long v = A<N - 1, M * 2>::v + A<N - 1, M * 2 + 1>::v; };\n'
                + 'template<int M> struct A<0, M> { static const long v = M; }; int main() { return A<30, 0>::v; }'],
            ['a macro bomb', `#define A0 x,x,x,x,x,x,x,x,x,x\n${Array.from({ length: 11 }, (_, i) => `#define A${i + 1} ${Array(10).fill(`A${i}`).join(',')}`).join('\n')}\nint x; int a[] = { A11 }; int main() {}`],
            ['a huge file as the result', 'int a[1L << 33] = {1}; int b[1L << 33] = {2}; int main() { return a[5] + b[7]; }'],
            ['sums without end', 'constexpr int f(int n) { int s = 0; for (int i = 0; i < 200000; i++) s ^= i * n; return s; }\n'
                + 'template<int N> struct S { static constexpr int v = f(N) ^ S<N - 1>::v; }; template<> struct S<0> { static constexpr int v = 0; };\n'
                + 'int main() { static_assert(S<800>::v == 1); }']
        ])('survive %s', async (_name, code) => {
            await compileError(code);
        });

        it('cut a flood of errors', async () => {
            const said = await compileError(`int main() {\n${'undefined_name_with_a_long_name_that_repeats();\n'.repeat(3000)}}`);
            expect(said.length).toBeLessThanOrEqual(128 * 1024 + 200);
        });

        it('take no options from the request', async () => {
            const answer = await run(CPP, '#include <iostream>\nint main() { std::cout << __cplusplus; }', '', {
                options: 'c++11', 'compiler-option-raw': '-std=c++11\n-fplugin=/tmp/x.so\n-o\n/usr/bin/g++-13', 'runtime-option-raw': '--x'
            });
            expect(answer).toMatchObject({ status: '0', program_output: '202002' });
        });

        it('do not run Java code while they compile', async () => {
            const said = await run(JAVA, `
                import javax.annotation.processing.*; import java.util.Set; import javax.lang.model.element.TypeElement;
                @SupportedAnnotationTypes("*")
                class P extends AbstractProcessor {
                    static { System.err.println("RAN"); }
                    public boolean process(Set<? extends TypeElement> a, RoundEnvironment e) { return false; }
                }
                @Deprecated class Main { static { System.out.println("start"); } public static void main(String[] a) {} }`);
            expect(said).toMatchObject({ status: '0', program_output: 'start\n', program_error: '' });
        });

        it('survive Java that grows while it is compiled', async () => {
            const doubled = Array.from({ length: 34 }, (_, i) => `static final String S${i + 1} = S${i} + S${i};`).join('\n');
            await compileError(`class Main { static final String S0 = "xxxxxxxx";\n${doubled}\npublic static void main(String[] a) { System.out.print(S34); } }`, JAVA);
            await compileError(`class Main { public static void main(String[] a) { int x = ${'('.repeat(30_000)}1${')'.repeat(30_000)}; } }`, JAVA);
        });
    });
});

describe.skipIf(!url)('what the site expects', () => {
    it('explains every end of a C++ program', async () => {
        expect(await cpp('cout << 1; cerr << "debug";')).toMatchObject({ status: '0', program_output: '1', program_error: 'debug', compiler_error: '' });
        expect(await cpp('return 3;')).toMatchObject({ status: '3' });
        expect(await cpp('volatile int* volatile p = nullptr; *p = 1;')).toMatchObject({ status: '139' });
        expect(await cpp('throw runtime_error("no");')).toMatchObject({ status: '134', program_error: expect.stringContaining('what():  no') });
        const wrong = await run(CPP, '#include <vector>\nint main() {\n    return nowhere; // é漢\n}');
        expect(wrong).toMatchObject({ status: '1', compiler_error: expect.stringContaining("prog.cc:3:12: error: 'nowhere' was not declared in this scope\n    3 |     return nowhere; // é漢\n") });
    });

    it('does not take a warning for an error', async () => {
        const said = await run(CPP, '#warning "error: not really"\nint main() { return 1; }');
        expect(said).toMatchObject({ status: '1', compiler_error: '', program_output: '' });
    });

    it('explains every end of a Java program', async () => {
        expect(await java('Scanner in = new Scanner(System.in); System.out.println(in.nextInt() + in.nextInt());', '1 2\n')).toMatchObject({ status: '0', program_output: '3\n', program_error: '', compiler_error: '' });
        expect(await java('System.exit(3);')).toMatchObject({ status: '3' });
        const thrown = await java('int[] all = {}; System.out.println(all[0]);');
        expect(thrown).toMatchObject({ status: '1', program_error: expect.stringMatching(/^Exception in thread "main" java\.lang\.ArrayIndexOutOfBounds[^]*\tat Main\.main\(prog\.java:4\)\n$/) });
        const wrong = await run(JAVA, 'class Main {\n    public static void main(String[] a) { return 1; }\n}');
        expect(wrong).toMatchObject({ status: '1', compiler_error: expect.stringMatching(/^prog\.java:2: error: incompatible types[^]*\n1 error\n$/) });
    });

    it('finds the class to start', async () => {
        expect(await run(JAVA, 'class Helper { void main() {} }\nclass Größe { static class In { public static void main(String... a) { System.out.print("é漢😀"); } } }'))
            .toMatchObject({ status: '0', program_output: 'é漢😀' });
        const none = await run(JAVA, 'class Solution { int f() { return 1; } }');
        expect(none).toMatchObject({ status: '1', compiler_error: expect.stringContaining('prog.java: error: no class has a method') });
    });

    it('refuses what it does not know', async () => {
        expect((await post({ compiler: CPP, code: 'x' }, { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
        expect((await post({ compiler: CPP, code: 'x' }, { headers: {} })).status).toBe(401);
        for (const body of [{ compiler: 'bash', code: 'id' }, { compiler: 'constructor', code: 'x' }, { compiler: CPP }, { compiler: CPP, code: '' }, { compiler: CPP, code: 'x'.repeat(150_001) },
            { compiler: CPP, code: 'x', stdin: 5 }, { compiler: CPP, code: 'x'.repeat(2_000_000) }]) {
            expect((await post(body)).status).toBe(400);
        }
    });
});
