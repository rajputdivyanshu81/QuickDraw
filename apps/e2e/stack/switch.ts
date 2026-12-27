import net from 'node:net';

/** Stands in front of the database. `off` ends all connections and takes no new ones. */
export async function databaseWithSwitch(address: string) {
    const url = new URL(address), target = { host: url.hostname, port: Number(url.port) || 5432 };
    const open = new Set<net.Socket>();
    let isOn = true;
    const server = net.createServer(client => {
        if (!isOn) return client.destroy();
        const database = net.connect(target);
        for (const [one, other] of [[client, database], [database, client]] as const) {
            open.add(one);
            one.on('error', () => {});
            one.on('close', () => { open.delete(one); other.destroy(); });
            one.pipe(other);
        }
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    url.hostname = '127.0.0.1';
    url.port = String((server.address() as net.AddressInfo).port);
    const off = () => { isOn = false; for (const socket of open) socket.destroy(); };
    return { address: url.href, off, on: () => { isOn = true; }, close: () => { off(); server.close(); } };
}
