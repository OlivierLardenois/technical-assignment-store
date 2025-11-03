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
  defaultPolicy: Permission = "rw";

  allowedToRead(key: string): boolean {
    const permission = this.getPermission(key);

    return permission === "r" || permission === "rw";
  }

  allowedToWrite(key: string): boolean {
    const permission = this.getPermission(key);

    return permission === "rw";
  }

  read(path: string): StoreResult {
    throw new Error("Method not implemented.");
  }

  write(path: string, value: StoreValue): StoreValue {
    throw new Error("Method not implemented.");
  }

  writeEntries(entries: JSONObject): void {
    throw new Error("Method not implemented.");
  }

  entries(): JSONObject {
    throw new Error("Method not implemented.");
  }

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
}
