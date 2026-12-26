// Stands in for @clerk/backend in the servers of the tests. Only hook.mjs brings it in.
import { idFromToken, isPerson, personOf } from './person.mjs';

/** @param {string} token */
export const verifyToken = async token => ({ sub: idFromToken(token) });

/** @param {string} id */
function userOf(id) {
    const { email, ...names } = personOf(id);
    return {
        ...names, username: null, primaryEmailAddressId: 'main',
        emailAddresses: [{ id: 'main', emailAddress: email, verification: { status: 'verified' } }]
    };
}

export const createClerkClient = () => ({
    users: {
        /** @param {string} id */
        getUser: async id => userOf(id),
        /** @param {{ emailAddress: string[] }} query */
        getUserList: async ({ emailAddress }) => ({
            data: emailAddress.map(address => address.split('@')[0] ?? '').filter(isPerson).map(userOf)
        })
    }
});
