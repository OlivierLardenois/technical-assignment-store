import { JSONArray, JSONObject, JSONPrimitive } from "./json-types";

export type Permission = "r" | "w" | "rw" | "none";

export type StoreResult = Store | JSONPrimitive | undefined;

export type StoreValue =
  | JSONObject
  | JSONArray
  | StoreResult
  | (() => StoreResult);

export interface IStore {
  defaultPolicy: Permission;
  allowedToRead(key: string): boolean;
  allowedToWrite(key: string): boolean;
  read(path: string): StoreResult;
  write(path: string, value: StoreValue): StoreValue;
  writeEntries(entries: JSONObject): void;
  entries(): JSONObject;
}

const permissionsRegistry = new WeakMap<object, Map<string, Permission>>()

const isJSONObject = ((value: StoreValue): value is JSONObject => {
  return value?.constructor === Object
})

export function Restrict(providedPermission?: Permission) {
  return (target: Store, key: string) => {
    const permission = providedPermission ?? target.defaultPolicy
    const targetPermissions = permissionsRegistry.get(target)

    if (!targetPermissions) {
      const permissions = new Map<string, Permission>()
      permissions.set(key, permission)

      permissionsRegistry.set(target, permissions)
    } else {
      targetPermissions.set(key, permission)
    }
  };
}

export class Store implements IStore {
  static STORE_PROPERTIES = Object.getOwnPropertyNames(Store.prototype);

  defaultPolicy: Permission = "rw";

  allowedToRead(key: string): boolean {
    const permission = this.getPermission(key);

    return permission === "r" || permission === "rw";
  }

  allowedToWrite(key: string): boolean {
    const permission = this.getPermission(key);

    return permission === "w" || permission === "rw";
  }

  read(path: string): StoreResult {
    const keys = path.split(":");
    let current: any = this;

    for (const [i, key] of keys.entries()) {
      if (!current.allowedToRead(key)) {
        throw new Error(`Not allowed to read key "${key}"`);
      }
      if (this.isStoreProperty(key)) {
        throw new Error(`Cannot read store property "${key}"`);
      }

      const isLastKey = i === keys.length - 1;
      const entry = current[key] instanceof Function ? current[key]() : current[key]

      if (isLastKey) {
        return entry
      }

      current = entry

      if (!(current instanceof Store)) {
        throw new Error(`Invalid path segment "${key}" on non-store object`);
      }
    }

    return undefined
  }

  write(path: string, value: StoreValue): StoreValue {
    const keys = path.split(":");
    let current: any = this;

    for (const [i, key] of keys.entries()) {
      if (this.isStoreProperty(key)) {
        throw new Error(`Cannot write to reserved store property "${key}"`);
      }

      const isLastKey = i === keys.length - 1;

      if (isLastKey) {
        if (!current.allowedToWrite(key)) {
          throw new Error(`Not allowed to write key "${key}"`);
        }

        if (isJSONObject(value)) {
          const nestedStore = new Store();
          nestedStore.defaultPolicy = current.defaultPolicy
          nestedStore.writeEntries(value);
          current[key] = nestedStore;
        } else {
          current[key] = value;
        }

        return current[key]
      } else if (current[key] === undefined) {
        if (!current.allowedToWrite(key)) {
          throw new Error(`Not allowed to write key "${key}"`);
        }

        const store = new Store()
        store.defaultPolicy = current.defaultPolicy
        current[key] = store
      }

      current = current[key]

      if (!(current instanceof Store)) {
        throw new Error(`Invalid path segment "${key}" on non-store object`);
      }
    }

    return value
  }

  writeEntries(entries: JSONObject): void {
    Object.entries(entries).forEach(([key, value]) => this.write(key, value))
  }

  entries(): JSONObject {
    const filteredEntries = Object.entries(this).filter(([key]) =>
      this.allowedToRead(key) && !Store.STORE_PROPERTIES.includes(key)
    )

    return Object.fromEntries(filteredEntries)
  }

  /**
   * Resolves the effective permission for a given property key.
   * 
   * This method walks up the prototype chain of the current Store instance,
   * checking the permissionsRegistry for an explicit permission for the key
   * at each level. If a permission is found, it is returned immediately.
   * If no explicit permission is found in the chain, the store's defaultPolicy is returned.
   */
  private getPermission(key: string): Permission {
    let proto = this;

    while (proto) {
      const permissions = permissionsRegistry.get(proto);
      const permission = permissions?.get(key);

      if (permission) {
        return permission;
      }

      proto = Object.getPrototypeOf(proto);
    }

    return this.defaultPolicy;
  }

  private isStoreProperty(key: string): boolean {
    return Store.STORE_PROPERTIES.includes(key);
  }
}
