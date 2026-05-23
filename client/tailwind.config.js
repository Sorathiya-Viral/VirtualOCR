/** * @module Tailwind_Config
 * @description Injects the official Canonical Ubuntu color palette.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
    content: [
        "./src/**/*.{js,jsx,ts,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                ubuntu: {
                    bg: '#F4F4F5',        // Light grey background
                    panel: '#FFFFFF',     // Clean white panels
                    border: '#D9D7D5',    // Ubuntu Warm Grey (Light)
                    text: {
                        main: '#2C001E',  // Dark Aubergine (Primary Text)
                        muted: '#77216F', // Canonical Aubergine (Secondary)
                        light: '#AEA79F'  // Ubuntu Warm Grey (Subtle)
                    },
                    accent: {
                        DEFAULT: '#E95420', // Ubuntu Orange
                        bg: '#FFF0EB',      // Highlight Background
                        border: '#F6BBA6',  // Highlight Border
                        hover: '#F2E9F0'    // Hover State Aubergine
                    }
                }
            },
            fontFamily: {
                sans: ['"Space Mono"', 'monospace'],
                mono: ['"Space Mono"', 'monospace']
            }
        },
    },
    plugins: [],
}