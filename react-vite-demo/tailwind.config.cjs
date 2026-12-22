/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        megaphone: {
          ink: '#0B111C',
          panel: '#0E1520',
          surface: '#121F35',
          line: '#2A384E',
          text: '#F3F6FC',
          muted: '#AEBBD0',
          blue: '#304DF4',
          lime: '#CDFF66',
        },
      },
    },
  },
  plugins: [],
}
