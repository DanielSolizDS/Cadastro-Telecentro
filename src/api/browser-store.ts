interface Ciphertext {
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

export interface BrowserDatabase {
  revision: string;
  accounts: Record<string, PasswordSlot>;
  vault: Ciphertext;
}

interface PasswordSlot extends Ciphertext {
  salt: Uint8Array<ArrayBuffer>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const recordKey = 'registry';
let database: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('Cadastro-Telecentro', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('vault');
      request.onsuccess = () => {
        const connection = request.result;
        connection.onversionchange = () => {
          connection.close();
          database = undefined;
        };
        resolve(connection);
      };
      request.onerror = () => reject(new Error('Não foi possível abrir os cadastros neste navegador.'));
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

export async function readDatabase(): Promise<BrowserDatabase | undefined> {
  const connection = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = connection.transaction('vault').objectStore('vault').get(recordKey);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Não foi possível ler os cadastros deste navegador.'));
  });
}

export async function writeDatabase(previous: BrowserDatabase | undefined, next: BrowserDatabase) {
  const connection = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = connection.transaction('vault', 'readwrite');
    const store = transaction.objectStore('vault');
    const request = store.get(recordKey);
    let changed = false;
    request.onsuccess = () => {
      const current: BrowserDatabase | undefined = request.result;
      if (current?.revision !== previous?.revision) {
        changed = true;
        transaction.abort();
        return;
      }
      store.put(next, recordKey);
    };
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(new Error(changed
      ? 'Outro acesso atualizou os cadastros. Tente novamente.'
      : 'Não foi possível salvar. Verifique o espaço e as permissões do navegador.'));
  });
}

export async function fingerprint(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function passwordKey(salt: Uint8Array<ArrayBuffer>, password: string): Promise<CryptoKey> {
  const input = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 },
    input,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

export function createVaultKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function wrapVaultKey(key: CryptoKey, password: string): Promise<PasswordSlot> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappingKey = await passwordKey(salt, password);
  const data = await crypto.subtle.wrapKey('raw', key, wrappingKey, { name: 'AES-GCM', iv });
  return { iv, salt, data };
}

export async function unwrapVaultKey(box: PasswordSlot, password: string): Promise<CryptoKey> {
  const wrappingKey = await passwordKey(box.salt, password);
  return crypto.subtle.unwrapKey(
    'raw', box.data, wrappingKey, { name: 'AES-GCM', iv: box.iv },
    { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'],
  );
}

export async function sealVault(key: CryptoKey, value: unknown): Promise<Ciphertext> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(value)));
  return { iv, data };
}

export async function openVault<T>(key: CryptoKey, box: Ciphertext): Promise<T> {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, key, box.data);
  return JSON.parse(decoder.decode(data)) as T;
}
