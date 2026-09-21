/* ==========================================================================
   Single source of truth for the menu and footer.
   Edit here and every page updates. Links are relative to the site root.
   ========================================================================== */
window.SITE = {
  name: "Your Site",
  tagline: "One sentence that says what this site is for.",

  /* Main menu. Add `children` to make a dropdown. */
  nav: [
    { label: "Home", href: "index.html" },
    { label: "About", href: "about.html" },
    {
      label: "Services",
      href: "services.html",
      children: [
        { label: "Example detail page", href: "article.html" }
        // { label: "Another page", href: "another-page.html" }
      ]
    },
    { label: "Contact", href: "contact.html" }
  ],

  /* Optional button at the right end of the menu. Remove to hide it. */
  cta: { label: "Get in touch", href: "contact.html" },

  footer: {
    /* Each column: a title and a list of links. */
    columns: [
      {
        title: "Site",
        links: [
          { label: "Home", href: "index.html" },
          { label: "About", href: "about.html" },
          { label: "Services", href: "services.html" },
          { label: "Contact", href: "contact.html" }
        ]
      },
      {
        title: "Contact",
        links: [
          { label: "hello@example.com", href: "mailto:hello@example.com" }
          // { label: "GitHub", href: "https://github.com/your-name" }
        ]
      }
    ],

    /* Small links next to the copyright line, e.g. privacy and terms. */
    legal: [
      // { label: "Privacy", href: "privacy.html" },
      // { label: "Terms", href: "terms.html" }
    ]
  }
};