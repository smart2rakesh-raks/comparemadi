/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        blinkit: '#F8CB46',
        zepto: '#8025FB',
        instamart: '#FC8019',
        bigbasket: '#84C225',
      },
    },
  },
  plugins: [],
}
