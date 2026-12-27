/**
 * Calls to the kernel that a program for an interview question never needs, but that most ways out of a sandbox do.
 * The kernel reads this list as a small program (BPF) before each call.
 */

interface Machine { arch: number; clone: number; clone3: number; socket: number; refused: number[] }

const MACHINES: Record<string, Machine> = {
    x64: {
        arch: 0xc000003e, clone: 56, clone3: 435, socket: 41,
        refused: [
            101, 310, 311, 312, // ptrace, process_vm_readv, process_vm_writev, kcmp
            272, 308, 155, 161, 165, 166, // unshare, setns, pivot_root, chroot, mount, umount2
            428, 429, 430, 431, 432, 433, 442, // open_tree, move_mount, fsopen, fsconfig, fsmount, fspick, mount_setattr
            321, 298, 323, 425, 426, 427, // bpf, perf_event_open, userfaultfd, io_uring_*
            248, 249, 250, // add_key, request_key, keyctl
            // Memory that belongs to no process, so nobody would count it
            319, 447, 29, // memfd_create, memfd_secret, shmget
            246, 320, 175, 313, 176, // kexec_load, kexec_file_load, init_module, finit_module, delete_module
            303, 304, 163, 167, 168, 169, 179 // name_to_handle_at, open_by_handle_at, acct, swapon, swapoff, reboot, quotactl
        ]
    },
    arm64: {
        arch: 0xc00000b7, clone: 220, clone3: 435, socket: 198,
        refused: [
            117, 270, 271, 272, 97, 268, 41, 51, 40, 39, 428, 429, 430, 431, 432, 433, 442,
            280, 241, 282, 425, 426, 427, 217, 218, 219, 279, 447, 194,
            104, 294, 105, 273, 106, 264, 265, 89, 224, 225, 142, 60
        ]
    }
};

const LOAD = 0x20, EQUAL = 0x15, AT_LEAST = 0x35, ANY_BIT = 0x45, RETURN = 0x06;
const ALLOW = 0x7fff0000, KILL = 0x80000000;
const fail = (errno: number) => 0x00050000 | errno;
const EPERM = 1, ENOSYS = 38, EAFNOSUPPORT = 97;
/** Every flag that makes a new namespace: CLONE_NEWNS, NEWCGROUP, NEWUTS, NEWIPC, NEWUSER, NEWPID and NEWNET */
const NEW_NAMESPACES = 0x7e020000;
/** Unix, IPv4 and IPv6. Others, such as vsock, lead to the machine underneath and do not care about network namespaces. */
const FAMILIES = [1, 2, 10];

export function seccompFilter(machine: string = process.arch): Buffer {
    const known = MACHINES[machine];
    if (!known) throw new Error(`No list of kernel calls for ${machine}`);
    const { arch, clone, clone3, socket, refused } = known;
    const steps: [code: number, whenTrue: number, whenFalse: number, value: number][] = [
        [LOAD, 0, 0, 4], // the kind of machine: another one has other numbers
        [EQUAL, 1, 0, arch],
        [RETURN, 0, 0, KILL],
        [LOAD, 0, 0, 0], // the number of the call
        // The old 32-bit way to make the same calls under other numbers
        [AT_LEAST, 0, 1, 0x40000000],
        [RETURN, 0, 0, KILL],
        ...refused.flatMap((call): typeof steps => [[EQUAL, 0, 1, call], [RETURN, 0, 0, fail(EPERM)]]),
        // Its flags are in memory, where they cannot be checked. Without it, libraries use clone.
        [EQUAL, 0, 1, clone3],
        [RETURN, 0, 0, fail(ENOSYS)],
        [EQUAL, 0, 4, clone],
        [LOAD, 0, 0, 16], // its first argument
        [ANY_BIT, 0, 1, NEW_NAMESPACES],
        [RETURN, 0, 0, fail(EPERM)],
        [RETURN, 0, 0, ALLOW],
        [EQUAL, 0, 5, socket],
        [LOAD, 0, 0, 16],
        ...FAMILIES.map((family, i): typeof steps[number] => [EQUAL, FAMILIES.length - i, 0, family]),
        [RETURN, 0, 0, fail(EAFNOSUPPORT)],
        [RETURN, 0, 0, ALLOW]
    ];
    // struct sock_filter { u16 code; u8 jt; u8 jf; u32 k; }
    const program = Buffer.alloc(steps.length * 8);
    steps.forEach(([code, whenTrue, whenFalse, value], i) => {
        program.writeUInt16LE(code, i * 8);
        program.writeUInt8(whenTrue, i * 8 + 2);
        program.writeUInt8(whenFalse, i * 8 + 3);
        program.writeUInt32LE(value >>> 0, i * 8 + 4);
    });
    return program;
}
