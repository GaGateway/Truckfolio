export async function checkPersistence(storage) {
    if (typeof storage?.persisted !== 'function')
        return typeof storage?.persist === 'function' ? 'not-granted' : 'unsupported';
    try {
        if (await storage.persisted())
            return 'granted';
        return typeof storage.persist === 'function' ? 'not-granted' : 'unsupported';
    }
    catch {
        return 'error';
    }
}
export async function requestPersistence(storage) {
    if (typeof storage?.persist !== 'function')
        return 'unsupported';
    try {
        return await storage.persist() ? 'granted' : 'not-granted';
    }
    catch {
        return 'error';
    }
}
