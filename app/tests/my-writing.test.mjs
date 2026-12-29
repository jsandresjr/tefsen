import test from 'node:test';
import assert from 'node:assert/strict';
import {writingPages, writingHeading, hasWritingDraft} from '../js/my-writing.mjs';

test('My Writing preserves direct links and identifies exactly one current page', () => {
  assert.deepEqual([...writingPages.keys()], ['drafts','scheduled','archive']);
  for (const selected of writingPages.keys()) {
    const markup = writingHeading(selected, label => label);
    assert.equal(markup.match(/aria-current=/g).length,1);
    assert.ok(markup.includes('href="#/library/'+selected+'" class="social-secondary" aria-current="page"'));
    for (const page of writingPages.keys()) assert.ok(markup.includes('href="#/library/'+page+'"'));
  }
});

test('Choosing a saved draft preserves polls, quotes and schedules, ignoring untouched defaults', () => {
  assert.equal(hasWritingDraft({text:' ',poll:null,options:{replyAudience:'everyone',ama:false,topic:''}}),false);
  assert.equal(hasWritingDraft({text:'',poll:{options:['a','b']}}),true);
  for (const options of [{quotedPostId:'one'},{scheduleTime:'2027-01-02'},{topic:'music'},{replyAudience:'closed'}])
    assert.ok(hasWritingDraft({text:'',options}));
});
