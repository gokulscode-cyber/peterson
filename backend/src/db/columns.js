// Maps a Mongoose schema to PostgreSQL columns. A nested object such as
// `permissions` is one JSONB column, not one column per flag.
const columns = schema => [...new Set(Object.keys(schema.paths).map(key => key.split(".")[0]))]
  .filter(key => key !== "__v");

const isJson = (schema, key) => {
  const field = schema.path(key);
  return !field || Boolean(field.$isSingleNested) || field.instance.includes("Array");
};

// Fields declared `select: false` are only returned when asked for.
const hidden = schema => columns(schema).filter(key => schema.path(key)?.options.select === false);

module.exports = { columns, isJson, hidden };
