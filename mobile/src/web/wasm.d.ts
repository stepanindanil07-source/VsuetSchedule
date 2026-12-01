declare module '*.wasm' {
  /** Номер ресурса: адрес даёт Asset.fromModule. */
  const resource: number;
  export default resource;
}
