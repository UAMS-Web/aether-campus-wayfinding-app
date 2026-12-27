import test from 'node:test'
import assert from 'node:assert/strict'
import {placeCategories, placeCategory, searchPlaces} from '@aether/wayfinding'

const place = (id, title, category = null, floor = null) => ({id, title, category, floor})
const food = {slug:'food', title:'Food and drink'}, clinic = {slug:'clinic', title:'Clinics'}
const places = [
  place('a', 'Bistro', food, 'Level 1'),
  place('b', 'Clinic Garden'),
  place('c', 'Heart Clinic', clinic, 'Level 2'),
  place('d', 'Café Élan', food, 'Level 12'),
  place('e', 'Children’s Wing', {slug:'building', title:null}, 'Rez-de-chaussée')
]
const ids = (search, category) => searchPlaces(places, {search, category}).map(p => p.id).join('')

test('part of a title, category or floor finds places, title matches first', () => {
  assert.equal(ids('istr'), 'a')
  assert.equal(ids('clinic'), 'bc')
  assert.equal(ids('drink'), 'ad')
  assert.equal(ids('level'), 'acd')
  const mixed = [place('x', 'Lobby', {slug:'c', title:'Cafes'}), place('y', 'Cafe')]
  assert.deepEqual(searchPlaces(mixed, {search:'cafe'}).map(p => p.id), ['y', 'x'])
})

test('every word must be found, in any of the three, and the whole phrase counts for more', () => {
  assert.equal(ids('level drink'), 'ad')
  assert.equal(ids('heart 2'), 'c')
  assert.equal(ids('garden heart'), '')
  const floors = [place('x', 'Desk 1', null, 'Level 3'), place('y', 'Desk', null, 'Level 1')]
  assert.deepEqual(searchPlaces(floors, {search:'level 1'}).map(p => p.id), ['y', 'x'])
  const titles = [place('x', 'Hall of the Garden'), place('y', 'Garden Hall')]
  for (const search of ['garden hall', 'garden   hall'])
    assert.deepEqual(searchPlaces(titles, {search}).map(p => p.id), ['y', 'x'])
})

test('case, accents, apostrophes and spacing are ignored either way', () => {
  for (const search of ['cafe elan', 'CAFÉ', 'Cafe\u0301', '  café   élan ']) assert.equal(ids(search), 'd', search)
  assert.equal(ids("children's"), 'e')
  assert.equal(ids('REZ-DE-CHAUSSEE'), 'e')
  assert.deepEqual(searchPlaces([place('x', 'Cafe')], {search:'café'}).map(p => p.id), ['x'])
})

test('letters and dashes that are not typed on every keyboard are found', () => {
  for (const [title, search] of [['Søren','soren'], ['Łódź','lodz'], ['Straße','strasse'], ['STRAẞE','strasse'], ['Κωνσταντίνος','κωνσταντινοσ'], ['Cœur','coeur'],
    ['X\u2013Ray','x-ray'], ['Out\u2011patient','out-patient']]) {
    assert.equal(searchPlaces([place('x', title)], {search}).length, 1, title)
    assert.equal(searchPlaces([place('x', search)], {search:title}).length, 1, search)
  }
  assert.equal(searchPlaces([place('x', 'Κωνσταντίνος')], {search:'κωνς'}).length, 1, 'part of a word typed so far')
})

test('a category narrows the list with or without text, and clearing both brings every place back', () => {
  assert.equal(ids('', 'food'), 'ad')
  assert.equal(ids('level 1', 'food'), 'ad')
  assert.equal(ids('garden', 'food'), '')
  assert.equal(ids('', 'gone'), '')
  for (const all of [searchPlaces(places), searchPlaces(places, {search:'  ', category:''})]) assert.deepEqual(all, places)
})

test('places with no category or floor are listed and found by title', () => {
  assert.equal(ids('garden'), 'b')
  const odd = [{id:'1', title:'One'}, {id:'2', title:'Two', category:'text', floor:7}, {id:'3', title:'Three', category:{}, floor:''}]
  assert.deepEqual(searchPlaces(odd), odd)
  assert.deepEqual(searchPlaces(odd, {search:'t'}).map(p => p.id), ['2', '3'])
  assert.deepEqual(placeCategories(odd), [])
})

test('nothing matching gives an empty list', () => {
  assert.equal(ids('zzz'), '')
  assert.deepEqual(searchPlaces([], {search:'a'}), [])
})

test('categories are listed once by title, and one with only a slug or a title still works', () => {
  assert.deepEqual(placeCategories(places), [{slug:'building', title:'building'}, clinic, food])
  assert.deepEqual(placeCategory({category:{slug:null, title:'Shops'}}), {slug:'Shops', title:'Shops'})
  assert.equal(ids('', 'building'), 'e')
  assert.equal(ids('building'), 'e')
})

test('a place is found by any of its other names, after places found by title', () => {
  const named = [
    {...place('x', 'Outpatient Center', clinic, 'Level 1'), keywords:['OPC', 'Clinique Générale']},
    {...place('y', 'Parking 3'), keywords:[]},
    place('z', 'OPC Garage')
  ]
  const found = search => searchPlaces(named, {search}).map(p => p.id).join('')
  assert.equal(found('opc'), 'zx', 'the title match comes first')
  assert.equal(found('clinique generale'), 'x')
  assert.equal(found('GÉNÉRALE'), 'x')
  assert.equal(found('generale level 1'), 'x', 'words may be spread over the fields')
  assert.equal(searchPlaces(named, {search:'opc', category:'clinic'}).length, 1)
})

test('other names that are missing or not a list of words are ignored', () => {
  for (const keywords of [undefined, null, 'garage', {0:'garage'}, 7, [null, 7, {}, ['garage'], '']]) {
    const one = [{...place('x', 'Parking 3'), keywords}]
    assert.deepEqual(searchPlaces(one, {search:'garage'}), [], JSON.stringify(keywords))
    assert.deepEqual(searchPlaces(one, {search:'parking'}), one)
    assert.deepEqual(searchPlaces(one), one)
  }
  const mixed = [{...place('x', 'Parking 3'), keywords:[null, 'Garage']}]
  assert.deepEqual(searchPlaces(mixed, {search:'garage'}), mixed)
})
